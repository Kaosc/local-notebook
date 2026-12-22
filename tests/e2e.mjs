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
const browser = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'], channel: process.env.CHROME_PATH ? undefined : 'chrome', executablePath: process.env.CHROME_PATH })
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
await context.addInitScript(() => {
  const root = () => navigator.storage.getDirectory()
  window.showOpenFilePicker = async () => Promise.all(window.pick.map(async (n) => (await root()).getFileHandle(n)))
  window.showDirectoryPicker = async () => (await root()).getDirectoryHandle('semester')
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
const inSidebar = (name) => page.getByRole('navigation').getByRole('button', { name, exact: true })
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
/** Chrome may still count the last click as leave to ask for access, and then the file opens by itself. */
const reopen = async () => {
  await page.reload()
  const canvas = page.locator('[data-page="0"] canvas')
  await button('Open file').or(canvas).first().waitFor()
  if (await button('Open file').isVisible()) await button('Open file').click()
  await canvas.waitFor()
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
  await inSidebar('Add PDFs to Leadership and Motivation').click()
  await page.locator('[data-page="0"] canvas').waitFor()
  const number = page.getByLabel('Page number')
  assert.equal(await number.inputValue(), '1')
  await number.click()
  await shot('0-page-focus')

  // Typing a page number goes there, with or without Enter. Too high a number goes to the last page.
  const topOf = (n) => page.locator(`[data-page="${n - 1}"]`).evaluate((el) => el.getBoundingClientRect().top)
  await number.fill('2')
  await until(async () => (await topOf(2)) < 100, 'page 2 without Enter')
  await number.fill('99')
  await number.press('Enter')
  assert.equal(await number.inputValue(), '3')
  assert.ok((await topOf(3)) < 400)
  await shot('0-page-number')
  assert.ok(await button('Next page').isDisabled())
  await button('Previous page').click()
  assert.equal(await number.inputValue(), '2')
  await until(async () => Math.abs((await topOf(2)) - 80) < 2, 'the arrow goes to page 2')
  await button('Next page').click()
  assert.equal(await number.inputValue(), '3')
  await number.fill('1')
  await number.press('Enter')
  await until(async () => (await topOf(1)) > 70, 'back to page 1')
  await page.locator('[data-page="0"] [data-testid=draw-layer]').waitFor()

  // Draw in two colors, erase one, undo, redo.
  await drag([[500, 350], [600, 400], [700, 330]])
  await button('Red').click()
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
  await page.getByText('Unsaved drawings').waitFor()
  await page.waitForTimeout(200)
  await page.addInitScript(() => (window.permission = 'prompt'))
  await reopen()
  assert.equal(await paths(), 1, 'the draft came back')

  // Save to original, reload, and erase what was saved.
  await button('Save').click()
  await shot('2-save')
  await button('Save to original').click()
  await page.getByText('Unsaved drawings').waitFor({ state: 'detached' })
  assert.equal(await annotations('midterm.pdf'), 1)
  await reopen()
  assert.equal(await paths(), 1, 'saved strokes stay editable')

  // Dark mode on the PDF.
  await button('Switch to dark mode').click()
  await page.waitForTimeout(300)
  await shot('3-dark')

  // A copy leaves the original alone and joins the group.
  await button('Blue').click()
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

  // Shapes and the highlighter draw, save and erase like the pen.
  await number.fill('2')
  await number.press('Enter')
  await until(async () => (await topOf(2)) < 100, 'page 2')
  const marks = () => page.locator('[data-page="1"] svg path').count()
  await button('Rectangle (R)').click()
  await drag([[400, 340], [560, 440]])
  await page.keyboard.press('c')
  await drag([[620, 340], [780, 440]])
  await page.mouse.click(900, 600)
  assert.equal(await marks(), 2, 'a click without dragging leaves no shape')
  await button('Highlighter (L)').click()
  await drag([[390, 262], [845, 262]])
  assert.equal(await marks(), 3)
  await shot('10-shapes-dark')
  await button('Save').click()
  await button('Save to original').click()
  await page.getByText('Unsaved drawings').waitFor({ state: 'detached' })
  assert.equal(await annotations('midterm (notes).pdf'), 5)
  await reopen()
  await number.fill('2')
  await number.press('Enter')
  await until(async () => (await marks()) === 3, 'shapes are still editable')
  await button('Eraser (E)').click()
  await drag([[480, 390], [490, 395]])
  assert.equal(await marks(), 3, 'erasing inside a rectangle leaves it')
  await drag([[380, 390], [420, 390]])
  assert.equal(await marks(), 2)
  await page.keyboard.press('Control+z')
  assert.equal(await marks(), 3)
  await button('Switch to light mode').click()
  await shot('10-shapes-light')
  await button('Switch to dark mode').click()
  await number.fill('1')
  await number.press('Enter')

  // The sidebar resizes between its limits and remembers its width.
  const sidebar = async () => Math.round((await page.getByRole('navigation').boundingBox()).width)
  await drag([[256, 600], [340, 600]])
  assert.equal(await sidebar(), 340)
  const overflow = () => page.locator('[data-scroller]').evaluate((el) => el.scrollWidth - el.clientWidth)
  await until(async () => (await overflow()) === 0, 'the PDF refits next to a wider sidebar')
  await page.mouse.move(700, 600)
  await shot('7-resized')
  await drag([[340, 600], [900, 600]])
  assert.equal(await sidebar(), 480)
  await drag([[480, 600], [20, 600]])
  assert.equal(await sidebar(), 190)
  assert.equal(await page.evaluate(() => localStorage.getItem('sidebar-width')), '190')
  await page.getByRole('separator', { name: 'Sidebar width' }).dblclick()
  assert.equal(await sidebar(), 256)

  // The sidebar hides, stays hidden after a reload, and comes back.
  await button('Hide sidebar').click()
  assert.equal(await page.getByRole('navigation').count(), 0)
  await until(async () => (await overflow()) === 0 && (await width()) > 1000, 'the PDF uses the freed space')
  await page.waitForTimeout(400)
  await shot('14-hidden')
  await page.reload()
  await button('Show sidebar').click()
  assert.equal(await sidebar(), 256)
  assert.equal(await button('Show sidebar').count(), 0)
  await shot('15-shown')

  // A group collapses, stays collapsed after a reload, and opens again.
  await page.locator('nav button[aria-expanded=true]').click()
  await inSidebar('midterm').waitFor({ state: 'detached' })
  await shot('8-collapsed')
  await page.reload()
  await page.locator('nav button[aria-expanded=false]').click()
  await inSidebar('midterm').waitFor()

  // The group's marker color comes from a palette with white and black.
  const marker = () => page.locator('[data-marker]').evaluate((el) => getComputedStyle(el).backgroundColor)
  for (const [name, rgb] of [['Black', 'rgb(0, 0, 0)'], ['White', 'rgb(255, 255, 255)']]) {
    await button('Edit Leadership and Motivation').click()
    await page.locator('label', { has: page.getByRole('radio', { name }) }).click()
    await shot(`9-palette-${name}`)
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
    await until(async () => (await marker()) === rgb, `${name} marker`)
    await page.mouse.move(700, 600)
    await shot(`9-marker-${name}`)
  }

  // A missing file can be reattached or removed.
  await page.evaluate(async () => {
    await (await navigator.storage.getDirectory()).removeEntry('midterm.pdf')
    window.pick = ['other.pdf']
  })
  await inSidebar('midterm').click()
  await page.getByText('File not found').waitFor()
  await shot('4-missing')
  await button('Reattach').click()
  await page.getByRole('heading', { name: 'other.pdf' }).waitFor()
  await page.locator('[data-page="0"] canvas').waitFor()
  await button('Remove other.pdf from group').click()
  await button('Remove').click()
  await inSidebar('other').waitFor({ state: 'detached' })

  // Whiteboard saves itself.
  await inSidebar('New whiteboard').click()
  await page.getByRole('heading', { name: 'Whiteboard 1' }).waitFor()
  await page.getByTestId('draw-layer').waitFor()
  await button('Pen (P)').click()
  await drag([[400, 300], [500, 200], [600, 350], [750, 250]])

  // Holding Space moves the board, even right after clicking a tool, and letting go returns to the pen.
  const view = () => page.getByTestId('draw-layer').getAttribute('viewBox')
  await button('Pen (P)').click()
  const start = await view()
  await page.keyboard.down('Space')
  await page.locator('[aria-label^="Move"][aria-pressed=true]').waitFor()
  await drag([[700, 500], [800, 560]])
  await page.keyboard.up('Space')
  assert.notEqual(await view(), start)
  assert.equal(await paths(), 1, 'moving draws nothing')
  await page.locator('[aria-label="Pen (P)"][aria-pressed=true]').waitFor()

  await page.waitForTimeout(300)
  await page.reload()
  await page.getByTestId('draw-layer').waitFor()
  assert.equal(await paths(), 1)
  await button('Fit drawing').click()
  await shot('5-whiteboard')

  // Home lists the whiteboards and groups, survives a reload and opens things.
  const main = page.getByRole('main')
  await button('Home').click()
  await main.getByRole('heading', { name: 'Home' }).waitFor()
  await main.getByRole('button', { name: 'Whiteboard 1' }).locator('path').first().waitFor({ state: 'attached' })
  await shot('11-home-dark')
  await button('Switch to light mode').click()
  await shot('11-home-light')
  await page.reload()
  await main.getByRole('heading', { name: 'Home' }).waitFor()
  await main.getByRole('button', { name: 'midterm (notes)' }).click()
  await main.getByRole('heading', { name: 'midterm (notes).pdf' }).waitFor()
  await button('Home').click()
  await main.getByRole('button', { name: 'Whiteboard 1' }).click()
  await main.getByRole('heading', { name: 'Whiteboard 1' }).waitFor()

  // A linked folder fills its group by itself.
  const inFolder = (add, remove = []) =>
    page.evaluate(
      async ([data, add, remove]) => {
        const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
        const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle('semester', { create: true })
        for (const name of add) {
          const w = await (await folder.getFileHandle(name, { create: true })).createWritable()
          await w.write(bytes)
          await w.close()
        }
        for (const name of remove) await folder.removeEntry(name)
        window.dispatchEvent(new Event('focus'))
      },
      [pdf, add, remove],
    )
  await inFolder(['week 1.pdf', 'todo.txt'])
  await button('New group').click()
  await page.getByPlaceholder('Class name').fill('Statistics')
  await page.keyboard.press('Enter')
  await inSidebar('Edit Statistics').click()
  await button('Link a folder').click()
  await page.getByRole('dialog').getByText('semester').waitFor()
  await shot('12-link-folder')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()

  await inSidebar('week 1').waitFor()
  assert.equal(await inSidebar('todo.txt').count(), 0)
  await inFolder(['week 10.pdf', 'week 2.pdf'])
  await inSidebar('week 10').waitFor()
  const names = await page.getByRole('navigation').getByRole('region', { name: 'Statistics' }).locator('li').allInnerTexts()
  assert.deepEqual(names.map((n) => n.trim()), ['week 1', 'week 2', 'week 10'])

  // Removed by hand stays away, deleted from the folder disappears, and a restart asks for one click.
  await inSidebar('Remove week 2.pdf from group').click()
  await button('Remove').click()
  await inFolder([], ['week 1.pdf'])
  await inSidebar('week 1').waitFor({ state: 'detached' })
  await page.reload()
  await inSidebar('Sync folder').waitFor()
  await shot('13-sync-folder')
  await inFolder(['week 3.pdf'])
  assert.equal(await inSidebar('week 3').count(), 0)
  await inSidebar('Sync folder').click()
  await inSidebar('week 3').waitFor()
  await inSidebar('Sync folder').waitFor({ state: 'detached' })
  assert.equal(await inSidebar('week 2').count(), 0)
  await inSidebar('week 3').click()
  await page.locator('[data-page="0"] canvas').waitFor()

  // A missing folder says so, and unlinking keeps the PDFs that are there.
  await page.evaluate(async () => {
    await (await navigator.storage.getDirectory()).removeEntry('semester', { recursive: true })
    window.dispatchEvent(new Event('focus'))
  })
  await inSidebar('Folder not found').click()
  await button('Unlink').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await inFolder(['week 4.pdf'])
  await page.waitForTimeout(300)
  assert.equal(await inSidebar('week 4').count(), 0)
  await inSidebar('week 3').waitFor()

  // Browsers without file access explain themselves instead of showing a dead button.
  await page.addInitScript(() => delete window.showOpenFilePicker)
  await page.addInitScript(() => delete Window.prototype.showOpenFilePicker)
  await page.reload()
  await inSidebar('Add PDFs to Leadership and Motivation').click()
  await page.getByRole('dialog').getByText('Open this site in Chrome or Edge').waitFor()
  await shot('6-unsupported')
  await button('Got it').click()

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
