/** Drives the built app in Chrome. Run `npm run build` first. */
import assert from 'node:assert/strict'
import { PDFDocument, StandardFonts } from '@cantoo/pdf-lib'
import { openApp } from './app.mjs'

const doc = await PDFDocument.create()
const font = await doc.embedFont(StandardFonts.Helvetica)
for (let i = 1; i <= 3; i++) {
  const page = doc.addPage([595, 842])
  page.drawText('Leadership and Motivation, midterm exam', { x: 60, y: 770, size: 18, font })
  page.drawText(`${i}. Compare transactional and transformational leadership.`, { x: 60, y: 720, size: 12, font })
}
const pdf = Buffer.from(await doc.save()).toString('base64')

const app = await openApp(4199)
const { page, errors, shot, button, inSidebar, until, renameGroup } = app
/** The small buttons in a row only exist while the pointer is on it. */
const rowButton = async (row, name) => {
  await page.getByRole('navigation').getByRole('listitem').filter({ has: page.getByRole('button', { name: row, exact: true }) }).last().hover()
  await inSidebar(name).last().click()
}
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

try {
  await page.evaluate(async (data) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
    const root = await navigator.storage.getDirectory()
    for (const name of ['midterm.pdf', 'other.pdf']) {
      const w = await (await root.getFileHandle(name, { create: true })).createWritable()
      await w.write(bytes)
      await w.close()
    }
  }, pdf)

  // A new group is made from the files that are picked, and named after the first.
  await button('New group').click()
  await shot('0-new-group')
  await page.evaluate(() => (window.pick = ['midterm.pdf']))
  await button('Choose files').click()
  await page.locator('[data-page="0"] canvas').waitFor()
  const number = page.getByLabel('Page number')
  assert.equal(await number.inputValue(), '1')
  await number.click()
  await shot('0-page-focus')
  await renameGroup('midterm', 'Leadership and Motivation')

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
  await until(async () => Math.abs((await topOf(2)) - 93) < 2, 'the arrow goes to page 2')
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

  // The PDF switches on its own, and remembers it. The app stays dark.
  const inverted = () => page.locator('[data-page="0"] .paper').first().evaluate((el) => getComputedStyle(el).filter !== 'none')
  const appDark = () => page.evaluate(() => document.documentElement.classList.contains('dark'))
  assert.equal(await inverted(), true)
  await button('Show this document in light mode').click()
  await until(async () => !(await inverted()), 'the PDF is light')
  assert.equal(await appDark(), true)
  await page.waitForTimeout(200)
  await shot('3-light-pdf-dark-app')
  await reopen()
  assert.equal(await inverted(), false)
  await button('Show this document in dark mode').click()
  await until(inverted, 'the PDF is dark again')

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

  // The last zoom carries over to the next PDF and survives a reload, fits included.
  const zoomed = () => page.getByRole('button', { name: /^\d+%$/ }).innerText()
  const openPdf = async (name) => {
    await inSidebar(name).click()
    await page.getByRole('heading', { name: `${name}.pdf` }).waitFor()
    const canvas = page.locator('[data-page="0"] canvas')
    await button('Open file').or(canvas).first().waitFor()
    if (await button('Open file').isVisible()) await button('Open file').click()
    await canvas.waitFor()
  }
  // Each PDF opens where it was left, after a refresh and after switching files, at any zoom.
  const spot = () =>
    page.locator('[data-scroller]').evaluate((el) => {
      const p = el.querySelector('[data-page="1"]')
      return (el.scrollTop - p.offsetTop) / p.offsetHeight
    })
  const readTo = async (down) => {
    await page.locator('[data-scroller]').evaluate((el, down) => {
      const p = el.querySelector('[data-page="1"]')
      el.scrollTop = p.offsetTop + down * p.offsetHeight
    }, down)
    await page.waitForTimeout(400)
  }
  const reopens = async (down, what) => {
    await page.locator('[data-page="1"] canvas').waitFor()
    await until(async () => Math.abs((await spot()) - down) < 0.02, what)
    assert.equal(await number.inputValue(), '2')
  }
  const opened = await page.getByRole('main').getByRole('heading').innerText()
  for (const zoom of ['Fit width', 'Fit page', 'Zoom in']) {
    await button(zoom).click()
    await readTo(0.3)
    await page.reload()
    await page.locator('[data-page="1"]').or(button('Open file')).first().waitFor()
    if (await button('Open file').isVisible()) await button('Open file').click()
    await reopens(0.3, `back at the same spot after a refresh, ${zoom}`)
  }
  await inSidebar(opened === 'midterm.pdf' ? 'other' : 'midterm').click()
  await page.getByRole('heading', { name: opened }).waitFor({ state: 'detached' })
  await page.locator('[data-page="0"] canvas').waitFor()
  assert.equal(await page.locator('[data-scroller]').evaluate((el) => el.scrollTop), 0, 'the other PDF has its own place')
  await inSidebar(opened.replace('.pdf', '')).click()
  await page.getByRole('heading', { name: opened }).waitFor()
  await reopens(0.3, 'back at the same spot after switching files')
  await readTo(-2)
  await button('Fit width').click()
  for (let i = 0; i < 3; i++) await button('Zoom in').click()
  const chosen = await zoomed()
  const large = await width()
  await openPdf('midterm')
  assert.equal(await zoomed(), chosen)
  assert.ok(Math.abs((await width()) - large) < 1, 'the other PDF opens with the same zoom')
  const sides = await page.locator('[data-scroller]').evaluate((el) => el.scrollLeft * 2 - (el.scrollWidth - el.clientWidth))
  assert.ok(Math.abs(sides) < 3, 'a wide page opens in the middle')
  await reopen()
  assert.equal(await zoomed(), chosen)
  await button('Fit page').click()
  const whole = parseInt(await zoomed()) // measured next to a scroll bar, so a little small
  await openPdf('midterm (notes)')
  assert.ok(Math.abs(parseInt(await zoomed()) - whole) <= 2, 'fit page carries over')
  await button('Fit width').click()
  await reopen()
  assert.ok(Math.abs((await width()) - before) < 20, 'fit width carries over')

  // Shortcuts: 1 to 4 for the size, F for the next color, B for the pen.
  const pressed = (name) => page.locator(`[role=toolbar] [aria-label="${name}"][aria-pressed=true]`).waitFor()
  const pen = () => page.evaluate(() => JSON.parse(localStorage.getItem('pen')))
  await page.keyboard.press('e')
  await page.keyboard.press('1')
  await pressed('Extra thin (1)')
  await pressed('Pen (B)')
  await page.keyboard.press('4')
  await pressed('Thick (4)')
  await page.keyboard.press('2')
  await pressed('Thin (2)')
  const colors = []
  for (let i = 0; i < 5; i++) {
    colors.push((await pen()).color)
    await page.keyboard.press('f')
    await page.waitForTimeout(50)
  }
  assert.equal(new Set(colors).size, 5)
  assert.equal((await pen()).color, colors[0], 'F comes back around')
  await page.keyboard.press('h')
  await page.keyboard.press('b')
  await pressed('Pen (B)')
  await page.keyboard.press('3')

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
  await drag([[265, 600], [349, 600]])
  assert.equal(await sidebar(), 340)
  const overflow = () => page.locator('[data-scroller]').evaluate((el) => el.scrollWidth - el.clientWidth)
  await until(async () => (await overflow()) === 0, 'the PDF refits next to a wider sidebar')
  await page.mouse.move(700, 600)
  await shot('7-resized')
  await drag([[349, 600], [900, 600]])
  assert.equal(await sidebar(), 480)
  await page.mouse.move(489, 600)
  await shot('7-hover-edge')
  await drag([[489, 600], [20, 600]])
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
  await rowButton('other', 'Remove other.pdf from group')
  await button('Remove').click()
  await inSidebar('other').waitFor({ state: 'detached' })

  // Whiteboard saves itself.
  await inSidebar('New whiteboard').click()
  await page.getByRole('heading', { name: 'Whiteboard 1' }).waitFor()
  await page.getByTestId('draw-layer').waitFor()
  await button('Pen (B)').click()
  await drag([[400, 300], [500, 200], [600, 350], [750, 250]])

  // Holding Space moves the board, even right after clicking a tool, and letting go returns to the pen.
  const view = () => page.getByTestId('draw-layer').getAttribute('viewBox')
  await button('Pen (B)').click()
  const start = await view()
  await page.keyboard.down('Space')
  await page.locator('[aria-label^="Move"][aria-pressed=true]').waitFor()
  await drag([[700, 500], [800, 560]])
  await page.keyboard.up('Space')
  assert.notEqual(await view(), start)
  assert.equal(await paths(), 1, 'moving draws nothing')
  await page.locator('[aria-label="Pen (B)"][aria-pressed=true]').waitFor()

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
  await button('Choose a folder').click()
  await renameGroup('semester', 'Statistics')

  await inSidebar('week 1').waitFor()
  assert.equal(await inSidebar('todo.txt').count(), 0)
  await inFolder(['week 10.pdf', 'week 2.pdf'])
  await inSidebar('week 10').waitFor()
  const names = await page.getByRole('navigation').getByRole('region', { name: 'Statistics' }).locator('li').allInnerTexts()
  assert.deepEqual(names.map((n) => n.trim()), ['week 1', 'week 2', 'week 10'])

  // Removed by hand stays away, deleted from the folder disappears, and a restart asks for one click.
  await rowButton('week 2', 'Remove week 2.pdf from group')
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

  // Subfolders with a PDF somewhere inside become groups in the group, as deep as they go.
  const inSubfolder = (path, name) =>
    page.evaluate(
      async ([data, path, name]) => {
        let folder = await (await navigator.storage.getDirectory()).getDirectoryHandle('semester')
        for (const part of path) folder = await folder.getDirectoryHandle(part, { create: true })
        if (name) {
          const w = await (await folder.getFileHandle(name, { create: true })).createWritable()
          await w.write(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)))
          await w.close()
        }
        window.dispatchEvent(new Event('focus'))
      },
      [pdf, path, name],
    )
  const region = (name) => page.getByRole('navigation').getByRole('region', { name, exact: true })
  const toggle = (name) => region(name).locator('h2 button').first()
  await inSubfolder(['empty'])
  await inSubfolder(['labs', 'lab 1'], 'sheet.pdf')
  await inSubfolder(['exams'], 'final.pdf')
  await region('Statistics').getByRole('region', { name: 'labs' }).waitFor()
  await region('Statistics').getByRole('region', { name: 'exams' }).waitFor()
  assert.equal(await region('empty').count(), 0)
  await toggle('labs').click()
  await region('labs').getByRole('region', { name: 'lab 1' }).waitFor()
  await toggle('lab 1').click()
  await toggle('exams').click()
  await inSidebar('sheet').click()
  await page.getByRole('heading', { name: 'sheet.pdf' }).waitFor()

  // Favorites: starred PDFs, in an order set by dragging.
  const favorites = region('Favorites')
  await rowButton('sheet', 'Star sheet.pdf')
  await rowButton('final', 'Star final.pdf')
  await rowButton('week 3', 'Star week 3.pdf')
  const favoriteNames = async () => (await favorites.locator('li').allInnerTexts()).map((n) => n.trim())
  await until(async () => (await favoriteNames()).length === 3, 'three favorites')
  assert.deepEqual(await favoriteNames(), ['sheet', 'final', 'week 3'])
  await favorites.locator('li').nth(2).dragTo(favorites.locator('li').nth(0), { targetPosition: { x: 40, y: 4 } })
  await until(async () => (await favoriteNames())[0] === 'week 3', 'week 3 dragged to the top')
  await button('Home').click() // an open PDF may ask for access on its own, which would cover the folder too
  await page.reload()
  await favorites.locator('li').nth(2).waitFor()
  assert.deepEqual(await favoriteNames(), ['week 3', 'sheet', 'final'])
  await inSidebar('Sync folder').click()
  await inSidebar('Sync folder').waitFor({ state: 'detached' })

  // Groups are reordered by dragging, only next to groups of the same level.
  const order = () => page.locator('nav section[aria-label] h2 button').evaluateAll((all) => all.map((b) => b.title))
  assert.equal((await order())[0], 'Leadership and Motivation')
  await toggle('Statistics').dragTo(toggle('Leadership and Motivation'), { targetPosition: { x: 60, y: 4 } })
  await until(async () => (await order())[0] === 'Statistics', 'Statistics dragged to the top')
  const [first, second] = (await order()).filter((n) => n === 'exams' || n === 'labs')
  await toggle(second).dragTo(toggle(first), { targetPosition: { x: 60, y: 4 } })
  await until(async () => (await order())[1] === second, 'an inner group moves up')
  const settled = await order()
  await toggle(second).dragTo(toggle('Leadership and Motivation'), { targetPosition: { x: 60, y: 4 } })
  await page.waitForTimeout(200)
  assert.deepEqual(await order(), settled, 'an inner group stays in its group')
  await toggle('Statistics').focus()
  await page.keyboard.press('Alt+ArrowDown')
  await until(async () => (await order())[0] === 'Leadership and Motivation', 'the keyboard moves groups too')

  // The drop line shows while dragging.
  const from = await toggle('Statistics').boundingBox()
  const to = await toggle('Leadership and Motivation').boundingBox()
  await page.mouse.move(from.x + 60, from.y + 15)
  await page.mouse.down()
  await page.mouse.move(to.x + 60, to.y + 12, { steps: 8 })
  await page.locator('[data-drop=before]').waitFor()
  await shot('16-dragging')
  await page.mouse.move(700, 600, { steps: 4 })
  await page.mouse.up()
  await until(async () => (await page.locator('[data-drop]').count()) === 0, 'the drop line goes away')

  // A group made by hand inside another one.
  await toggle('Leadership and Motivation').hover()
  await inSidebar('New group in Leadership and Motivation').click()
  await page.evaluate(() => (window.pick = ['other.pdf']))
  await button('Choose files').click()
  await renameGroup('other', 'Old exams')
  await region('Leadership and Motivation').getByRole('region', { name: 'Old exams' }).waitFor()
  await page.mouse.move(700, 600)
  await shot('17-nested-dark')
  await button('Switch to light mode').or(button('Switch to dark mode')).click()
  await shot('17-nested-light')
  await button('Home').click()
  await page.getByRole('main').getByRole('region', { name: 'labs' }).first().waitFor()
  await shot('18-home-nested')

  // Every level has its own indent line.
  const lineAt = (name) =>
    region(name).evaluate((el) => [...el.children].find((c) => getComputedStyle(c).borderLeftWidth === '1px').offsetLeft + el.getBoundingClientRect().left)
  const lines = [await lineAt('Statistics'), await lineAt('labs'), await lineAt('lab 1')]
  assert.ok(lines[0] < lines[1] && lines[1] < lines[2])

  // Removing an inner group keeps its subfolder away. A subfolder deleted on disk takes its group along.
  await toggle('exams').hover()
  await inSidebar('Edit exams').click()
  await page.getByText('follows the subfolder "exams"').waitFor()
  await shot('19-edit-inner')
  await page.getByRole('dialog').getByRole('button', { name: 'Remove group' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Remove', exact: true }).click()
  await region('exams').waitFor({ state: 'detached' })
  assert.deepEqual(await favoriteNames(), ['week 3', 'sheet'])
  await inSubfolder(['exams'], 'resit.pdf')
  await page.waitForTimeout(300)
  assert.equal(await region('exams').count(), 0)
  await page.evaluate(async () => {
    const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle('semester')
    await folder.removeEntry('labs', { recursive: true })
    window.dispatchEvent(new Event('focus'))
  })
  await region('labs').waitFor({ state: 'detached' })
  await until(async () => (await favoriteNames()).join() === 'week 3', 'the favorite left with its file')

  // Data saved by the version before favorites and nesting still opens.
  await page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('keyval-store')
        open.onerror = reject
        open.onsuccess = () => {
          const store = open.result.transaction('keyval', 'readwrite').objectStore('keyval')
          store.get('library').onsuccess = (e) => {
            const { groups, boards } = e.target.result
            const old = groups.filter((g) => !g.parent).map((g) => ({ ...g, color: '#8c8c8c' }))
            store.put({ groups: old, boards }, 'library').onsuccess = resolve
          }
        }
      }),
  )
  await page.reload()
  await favorites.getByText('Star a file').waitFor()
  await inSidebar('week 3').waitFor()
  await inSidebar('Whiteboard 1').waitFor()
  await inSidebar('Sync folder').click()
  await inSidebar('Sync folder').waitFor({ state: 'detached' })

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
  await inSidebar('Add files to Leadership and Motivation').click()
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
  await app.close()
}
