/** Opens Word, Excel and PowerPoint files in the built app. Run `npm run build` first. */
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { openApp } from './app.mjs'

const app = await openApp(4194)
const { page, button, inSidebar, until, renameGroup, putFile, shot, errors, close } = app
const main = page.getByRole('main')
const number = page.getByLabel('Page number')
const zoom = async () => Number((await page.locator('header').innerText()).match(/(\d+)%/)[1])
const opened = async (name) => {
  await page.getByRole('heading', { name, exact: true }).waitFor()
  await page.locator('[data-office] canvas').first().waitFor()
}

const outside = []
page.on('request', (r) => /^https?:\/\/(?!localhost)/.test(r.url()) && outside.push(r.url()))

try {
  const names = readdirSync('tests/office')
  for (const name of names) await putFile(name, readFileSync(`tests/office/${name}`))
  await button('New group').click()
  await page.evaluate((names) => (window.pick = names), ['report.docx', ...names.filter((n) => n !== 'report.docx')])
  await button('Choose files').click()

  // Word: pages, text that can be selected, fits, and nothing to draw or save with.
  await opened('report.docx')
  await renameGroup('report', 'Office')
  await main.getByText('Transformational leadership').first().waitFor()
  await main.getByText('of 5').waitFor()
  await shot('o1-word')
  assert.equal(await button('Save').count() + (await button('Pen (B)').count()), 0)
  const wide = await zoom()
  await button('Fit page').click()
  await until(async () => (await zoom()) < wide, 'the page fits')
  const whole = await zoom()
  await number.fill('3')
  await number.press('Enter')
  await main.getByText('Chapter 2').first().waitFor()
  await button('Next page').click()
  await until(async () => (await number.inputValue()) === '4', 'the next page')
  await page.waitForTimeout(300)

  // The exact spot and the zoom are still there after a refresh, and slides share the zoom choice.
  const spot = () =>
    page.locator('[data-page-index="3"]').first().evaluate((el) => {
      const box = el.getBoundingClientRect()
      return (document.querySelector('[data-office]').getBoundingClientRect().top - box.top) / box.height
    })
  await page.mouse.move(760, 450)
  await page.mouse.wheel(0, 200)
  await page.waitForTimeout(500)
  const left = await spot()
  assert.ok(left > 0.1)
  await page.reload()
  await opened('report.docx')
  await until(async () => (await number.inputValue()) === '4', 'back on page 4')
  assert.ok(Math.abs((await zoom()) - whole) <= 2)
  await until(async () => Math.abs((await spot()) - left) < 0.02, 'back at the same spot')

  // PowerPoint, light and dark.
  await inSidebar('slides').click()
  await opened('slides.pptx')
  await main.getByText('of 4').waitFor()
  await button('Fit width').click()
  await number.fill('3')
  await number.press('Enter')
  await page.waitForTimeout(500)
  await shot('o2-powerpoint')
  await button('Show this document in dark mode').click()
  await page.waitForTimeout(300)
  await shot('o3-powerpoint-dark')

  // Ctrl and the wheel zoom, and the app keeps that zoom.
  const before = await zoom()
  await page.mouse.move(760, 450)
  await page.keyboard.down('Control')
  await page.mouse.wheel(0, 200)
  await page.keyboard.up('Control')
  await until(async () => (await zoom()) < before, 'ctrl and the wheel zoom out')
  await page.waitForTimeout(300)
  const small = await zoom()
  await inSidebar('report').click()
  await opened('report.docx')
  await until(async () => Math.abs((await zoom()) - small) <= 1, 'the zoom moves along')

  // Excel: sheets instead of pages, a zoom of its own, and the open sheet is remembered.
  for (const name of ['grades', 'old']) {
    await inSidebar(name).click()
    await opened(`${name}.${name === 'old' ? 'xls' : 'xlsx'}`)
    assert.equal(await zoom(), 100)
    await page.waitForTimeout(300)
    await shot(`o4-excel-${name}`)
  }
  await main.getByText('Second', { exact: true }).click()
  await page.waitForTimeout(500)
  await button('Zoom in').click()
  await until(async () => (await zoom()) > 100, 'sheets zoom')
  await page.reload()
  await opened('old.xls')
  await until(async () => (await zoom()) > 100, 'the sheet zoom is kept')
  await page.waitForTimeout(300)
  await shot('o5-second-sheet')

  // So is how far a sheet was scrolled.
  await main.getByText('Grades', { exact: true }).click()
  await page.mouse.move(700, 400)
  await page.mouse.wheel(0, 600)
  await page.waitForTimeout(600)
  const picture = () => page.locator('[data-office] canvas').first().evaluate((c) => c.toDataURL())
  const scrolled = await picture()
  await shot('o6-scrolled-sheet')
  await page.reload()
  await opened('old.xls')
  await until(async () => (await picture()) === scrolled, 'the sheet is scrolled to the same rows')

  // Files that cannot be shown say why.
  await inSidebar('locked').click()
  await main.getByText('It has a password.').waitFor()
  await inSidebar('partly').click()
  await main.getByText('older Office format is only partly supported').waitFor()

  assert.deepEqual(outside, [], 'nothing is fetched from the internet')
  assert.deepEqual(errors, [])
  console.log('All Office checks passed')
} finally {
  await close()
}
