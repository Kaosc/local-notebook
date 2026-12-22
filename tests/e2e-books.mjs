/** Opens EPUB and MOBI books in the built app. Run `npm run build` first. */
import assert from 'node:assert/strict'
import { createServer } from 'node:net'
import { openApp } from './app.mjs'
import { makeEpub, makeMobi } from './make-books.mjs'

const app = await openApp(4198)
const { page, errors, shot, button, inSidebar, until, putFile } = app

// Stands in for the internet and counts every connection, even one that never asks for anything.
let connections = 0
const outside = createServer((socket) => {
  connections++
  socket.destroy()
}).listen(4196)
let popups = 0
page.context().on('page', () => popups++)

const hostile = `
  <script>top.hacked = 'inline'</script><script src="evil.js"></script>
  <img src="nothing.png" onerror="top.hacked = 'handler'" alt=""/>
  <img src="http://localhost:4196/track.png" alt=""/>
  <link rel="stylesheet" href="http://localhost:4196/style.css"/><div style="background: url(http://localhost:4196/bg.png)">x</div>
  <meta http-equiv="refresh" content="0; url=http://localhost:4196/refresh"/>
  <iframe src="http://localhost:4196/frame"></iframe>
  <p><a id="js-link" href="javascript:top.hacked='link'">press</a> <a id="inner" href="c3.xhtml#top">to chapter 3</a></p>`

const percent = async () => parseInt(await page.getByLabel('Read so far').innerText())
const frame = () => page.frames().find((f) => f !== page.mainFrame() && f.url().startsWith('blob:'))
/** The frame is replaced with each chapter, so it can be gone for a moment. */
const chapter = async () => frame()?.locator('h1').innerText({ timeout: 500 }).catch(() => '')
const heading = () => page.locator('header').innerText()

try {
  await putFile('leading.epub', makeEpub(hostile))
  await putFile('old.mobi', makeMobi(`<html><body><h1>Old Kindle book</h1>${'<p>Plain words from an old reader. </p>'.repeat(400)}<mbp:pagebreak/><h1>Part two</h1><p>The end.</p></body></html>`))
  await putFile('locked.mobi', makeMobi('<p>secret</p>', 2))
  await putFile('broken.epub', Buffer.from('not a book'))
  await button('New group').click()
  await page.getByPlaceholder('Group name').fill('Reading')
  await page.keyboard.press('Enter')
  await page.evaluate(() => (window.pick = ['leading.epub', 'old.mobi', 'broken.epub', 'locked.mobi']))
  await inSidebar('Add files to Reading').click()

  // The EPUB opens at its start, with nothing in it running or reaching the internet.
  await page.getByRole('heading', { name: 'leading.epub' }).waitFor()
  await until(async () => (await chapter()) === 'Chapter 1', 'chapter 1')
  await shot('b1-epub')
  await frame().locator('#js-link').click()
  await page.waitForTimeout(500)
  assert.equal(await page.evaluate(() => window.hacked), undefined, 'scripts in a book do not run')
  assert.equal(connections, 0, 'a book loads nothing from the internet')
  assert.equal(popups, 0)
  const blocked = errors.splice(0)
  assert.ok(blocked.every((e) => /sandbox|Content Security Policy|ERR_FILE_NOT_FOUND|Failed to load resource/i.test(e)), blocked.join('\n'))

  // Pages turn with the button, the keyboard (also after clicking in the text) and the wheel.
  const start = await percent()
  await button('Next page').click()
  await until(async () => (await percent()) > start, 'the button turns the page')
  let last = await percent()
  await page.waitForTimeout(200)
  await page.mouse.click(700, 400)
  await page.keyboard.press('ArrowRight')
  await until(async () => (await percent()) > last, 'the arrow key turns the page')
  last = await percent()
  await page.waitForTimeout(400)
  await page.mouse.wheel(0, 100)
  await until(async () => (await percent()) > last, 'the wheel turns the page')
  last = await percent()
  await page.waitForTimeout(200)
  await button('Previous page').click()
  await until(async () => (await percent()) < last, 'and back')

  // The contents. A click right after a page turn is ignored, so wait a moment.
  await page.waitForTimeout(300)
  await button('Contents').click()
  await shot('b2-contents')
  await page.getByRole('dialog').getByRole('button', { name: 'Chapter 2' }).click()
  await until(async () => (await heading()).includes('Chapter 2'), 'the contents lead to chapter 2')
  await until(async () => (await chapter()) === 'Chapter 2', 'chapter 2 shows')
  await page.waitForTimeout(200)
  await button('Next page').click()
  await page.waitForTimeout(300)

  // A link inside the book leads to another chapter.
  await button('Contents').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Chapter 1' }).click()
  await until(async () => (await chapter()) === 'Chapter 1', 'back to chapter 1')
  await page.waitForTimeout(300)
  await frame().locator('#inner').click()
  await until(async () => (await chapter()) === 'Chapter 3', 'the link leads to chapter 3')
  await button('Contents').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Chapter 2' }).click()
  await until(async () => (await heading()).includes('Chapter 2'), 'chapter 2 again')
  await page.waitForTimeout(300)
  await button('Next page').click()
  await page.waitForTimeout(300)
  errors.length = 0 // chapter 1 complained about its blocked parts again

  // Bigger text, even where the book fixes its size, and no line is cut off at the edge of a page.
  const lineHeight = () => frame().locator('p').first().evaluate((p) => p.getClientRects()[0].height / p.getBoundingClientRect().width)
  const before = await lineHeight()
  await button('Larger text').click()
  await button('Larger text').click()
  await until(async () => (await lineHeight()) > before * 1.2, 'the text grows')
  const cut = await frame().evaluate(() => {
    const limit = document.documentElement.clientHeight
    return [...document.querySelectorAll('p')].flatMap((p) => [...p.getClientRects()]).filter((r) => r.bottom > limit + 1).length
  })
  assert.equal(cut, 0)
  await shot('b3-larger')

  // The place and the size are still there after a reload.
  const left = await percent()
  await page.waitForTimeout(200)
  await page.reload()
  await until(async () => (await chapter()) === 'Chapter 2', 'the same chapter after a reload')
  await until(async () => Math.abs((await percent()) - left) <= 2, 'the same page after a reload')

  // Light and dark on their own.
  const ink = () => frame().locator('p').first().evaluate((p) => getComputedStyle(p).color)
  const dark = await page.evaluate(() => document.documentElement.classList.contains('dark'))
  await button(dark ? 'Show this document in light mode' : 'Show this document in dark mode').click()
  await until(async () => (await ink()) === (dark ? 'rgb(0, 0, 0)' : 'rgb(220, 220, 220)'), 'the book switches')
  assert.equal(await page.evaluate(() => document.documentElement.classList.contains('dark')), dark)
  await page.waitForTimeout(300)
  await shot('b4-switched')

  // The old Kindle format.
  await inSidebar('old').click()
  await until(async () => (await chapter()) === 'Old Kindle book', 'the MOBI opens')
  await page.waitForTimeout(300)
  await shot('b5-mobi')
  const mobi = await percent()
  await button('Next page').click()
  await until(async () => (await percent()) > mobi, 'pages turn in a MOBI')
  assert.deepEqual(errors, [])

  // A file that is not really a book says so, and so does a copy-protected one.
  await inSidebar('broken').click()
  await page.getByRole('heading', { name: 'broken.epub' }).waitFor()
  await page.getByText('This file cannot be opened').waitFor()
  await inSidebar('locked').click()
  await page.getByRole('heading', { name: 'locked.mobi' }).waitFor()
  await page.getByText('This file cannot be opened').waitFor()
  errors.length = 0

  // Going back to a book returns to the page it was left at.
  await inSidebar('leading').click()
  await until(async () => frame() && Math.abs((await percent()) - left) <= 2, 'back where it was left')

  // Linked folders bring books too.
  await putFile('week 1.epub', makeEpub(''), 'semester')
  await putFile('notes.txt', Buffer.from('no'), 'semester')
  await page.getByRole('navigation').getByRole('region', { name: 'Reading' }).hover()
  await inSidebar('Edit Reading').click()
  await button('Link a folder').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await inSidebar('week 1').waitFor()
  assert.equal(await inSidebar('notes.txt').count(), 0)

  assert.deepEqual(errors, [])
  console.log('All book checks passed')
} catch (error) {
  await shot('b-failure')
  console.error('Page errors:', errors)
  throw error
} finally {
  await app.close()
  outside.close()
}
