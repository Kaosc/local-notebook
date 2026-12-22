/**
 * Drives the built app in Chrome. Run `npm run build` first.
 * The system file pickers cannot be automated, so they are replaced with real file
 * handles from the browser's private file system. Everything after the picker is real.
 */
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { PDFDocument, StandardFonts } from '@cantoo/pdf-lib'
import { chromium } from 'playwright'
import { preview } from 'vite'

mkdirSync('test-output', { recursive: true })

const doc = await PDFDocument.create()
const font = await doc.embedFont(StandardFonts.Helvetica)
for (let i = 1; i <= 3; i++) {
  const page = doc.addPage([595, 842])
  page.drawText('Leadership and Motivation, midterm exam', { x: 60, y: 770, size: 18, font })
  page.drawText(`${i}. Compare transactional and transformational leadership.`, { x: 60, y: 720, size: 12, font })
}
const pdf = Buffer.from(await doc.save()).toString('base64')

const server = await preview({ preview: { port: 4199 } })
const browser = await chromium.launch({ channel: process.env.CHROME_PATH ? undefined : 'chrome', executablePath: process.env.CHROME_PATH })
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
await context.addInitScript(() => {
  const root = () => navigator.storage.getDirectory()
  window.showOpenFilePicker = async () => Promise.all(window.pick.map(async (n) => (await root()).getFileHandle(n)))
  window.showSaveFilePicker = async (o) => (await root()).getFileHandle(o.suggestedName, { create: true })
  // The private file system needs no permission and lacks these two methods in some versions.
  FileSystemHandle.prototype.queryPermission = async () => window.permission ?? 'granted'
  FileSystemHandle.prototype.requestPermission = async () => (window.permission = 'granted')
})
const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))

const shot = (name) => page.screenshot({ path: `test-output/${name}.png` })
const button = (name, exact = true) => page.getByRole('button', { name, exact })
const paths = () => page.locator('[data-testid=draw-layer] path').count()
const annotations = async (name) => {
  const bytes = await page.evaluate(async (n) => {
    const file = await (await (await navigator.storage.getDirectory()).getFileHandle(n)).getFile()
    return [...new Uint8Array(await file.arrayBuffer())]
  }, name)
  const saved = await PDFDocument.load(Uint8Array.from(bytes))
  return saved.getPages().reduce((sum, p) => sum + (p.node.Annots()?.size() ?? 0), 0)
}
const drag = async (points) => {
  await page.mouse.move(...points[0])
  await page.mouse.down()
  for (const p of points.slice(1)) await page.mouse.move(...p, { steps: 8 })
  await page.mouse.up()
}
const until = async (check, what) => {
  for (let i = 0; i < 50; i++) {
    if (await check()) return
    await page.waitForTimeout(100)
  }
  assert.fail(`Timed out: ${what}`)
}

try {
  await page.goto('http://localhost:4199/')
  await page.evaluate(async (data) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
    const root = await navigator.storage.getDirectory()
    for (const name of ['midterm.pdf', 'other.pdf']) {
      const w = await (await root.getFileHandle(name, { create: true })).createWritable()
      await w.write(bytes)
      await w.close()
    }
  }, pdf)

  await button('New group').click()
  await page.getByPlaceholder('Class name').fill('Leadership and Motivation')
  await page.keyboard.press('Enter')
  await page.evaluate(() => (window.pick = ['midterm.pdf']))
  await button('Add PDFs to Leadership and Motivation').click()
  await page.locator('[data-page="0"] canvas').waitFor()
  await page.getByText('Page 1 of 3').waitFor()

  // Draw in two colors, erase one, undo, redo.
  await drag([[500, 350], [600, 400], [700, 330]])
  await button('Red pen').click()
  await drag([[500, 500], [600, 520], [750, 480]])
  assert.equal(await paths(), 2)
  await shot('1-light')
  await button('Eraser (E)').click()
  await drag([[600, 300], [600, 450]])
  assert.equal(await paths(), 1, 'the eraser removes the stroke it crosses')
  await page.keyboard.press('Control+z')
  assert.equal(await paths(), 2)
  await page.keyboard.press('Control+y')
  assert.equal(await paths(), 1)

  // Unsaved drawings survive a reload, and the browser may need to ask for access again.
  await page.getByText('unsaved drawings').waitFor()
  await page.waitForTimeout(200)
  await page.addInitScript(() => (window.permission = 'prompt'))
  await page.reload()
  await button('Open file').click()
  await page.locator('[data-page="0"] canvas').waitFor()
  assert.equal(await paths(), 1, 'the draft came back')

  // Save to original, reload, and erase what was saved.
  await button('Save').click()
  await shot('2-save')
  await button('Save to original').click()
  await page.getByText('unsaved drawings').waitFor({ state: 'detached' })
  assert.equal(await annotations('midterm.pdf'), 1)
  await page.reload()
  await button('Open file').click()
  await page.locator('[data-page="0"] canvas').waitFor()
  assert.equal(await paths(), 1, 'saved strokes stay editable')

  // Dark mode on the PDF.
  await button('Switch to dark mode').click()
  await page.waitForTimeout(300)
  await shot('3-dark')

  // A copy leaves the original alone and joins the group.
  await button('Blue pen').click()
  await drag([[500, 600], [700, 620]])
  await button('Save').click()
  await button('Save a copy').click()
  await page.getByRole('heading', { name: 'midterm (notes).pdf' }).waitFor()
  await page.locator('[data-page="0"] canvas').waitFor()
  assert.equal(await paths(), 2)
  assert.equal(await annotations('midterm.pdf'), 1)
  assert.equal(await annotations('midterm (notes).pdf'), 2)

  // Zoom and fit.
  const width = async () => (await page.locator('[data-page="0"]').boundingBox()).width
  const before = await width()
  await button('Zoom in').click()
  await until(async () => (await width()) > before * 1.15, 'zoom in')
  await button('Fit page').click()
  await until(async () => (await page.locator('[data-page="0"]').boundingBox()).height < 744, 'fit page')
  await button('Fit width').click()
  await until(async () => Math.abs((await width()) - before) < 20, 'fit width')

  // A missing file can be reattached or removed.
  await page.evaluate(async () => {
    await (await navigator.storage.getDirectory()).removeEntry('midterm.pdf')
    window.pick = ['other.pdf']
  })
  await button('midterm').click()
  await page.getByText('File not found').waitFor()
  await shot('4-missing')
  await button('Reattach').click()
  await page.getByRole('heading', { name: 'other.pdf' }).waitFor()
  await page.locator('[data-page="0"] canvas').waitFor()
  await button('Remove other.pdf from group').click()
  await button('Remove').click()
  await button('other').waitFor({ state: 'detached' })

  // Whiteboard saves itself.
  await button('New whiteboard').click()
  await page.getByRole('heading', { name: 'Whiteboard 1' }).waitFor()
  await page.getByTestId('draw-layer').waitFor()
  await drag([[400, 300], [500, 200], [600, 350], [750, 250]])
  await page.waitForTimeout(300)
  await page.reload()
  await page.getByTestId('draw-layer').waitFor()
  assert.equal(await paths(), 1)
  await button('Fit drawing').click()
  await shot('5-whiteboard')

  assert.deepEqual(errors, [])
  console.log('All browser checks passed')
} catch (error) {
  await shot('failure')
  console.error('Page errors:', errors)
  throw error
} finally {
  await browser.close()
  await server.close()
}
