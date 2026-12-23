/** Opens Markdown files in a real browser: how they look, that nothing in them runs, and editing. */
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { openApp } from './app.mjs'

let visits = 0
const outside = createServer((_, res) => (visits++, res.end())).listen(4196)
const { page, button, inSidebar, until, putFile, shot, errors, close } = await openApp(4195)

const notes = `---
title: Notes
---
# Week 1

Some **bold** text, \`code\` and a [link](https://example.com/). [Jump](#the-end) and a footnote[^1].

- [x] Read chapter 1
- [ ] Read chapter 2

| Term | Meaning |
| --- | --- |
| Ağaç | Tree |

> A quote

\`\`\`js
const a = 1
\`\`\`

<details><summary>More</summary>Hidden part</details>

![A chart](http://localhost:4196/chart.png)
<script>window.hacked = 1</script>
<img src="x" onerror="window.hacked = 1">
<iframe src="http://localhost:4196/frame"></iframe>
[Bad](javascript:window.hacked=1)

${'A long line of text that fills the page.\n\n'.repeat(60)}
## The end

[^1]: The footnote.
`.replace(/\n/g, '\r\n')
const onDisk = (name) =>
  page.evaluate(async (n) => {
    const file = await (await (await navigator.storage.getDirectory()).getFileHandle(n)).getFile()
    return file.text()
  }, name)

try {
  await putFile('notes.md', Buffer.from(notes))
  await putFile('other.markdown', Buffer.from('# Other'))
  await button('New group').click()
  await page.getByPlaceholder('Group name').fill('Reading')
  await page.keyboard.press('Enter')
  await page.evaluate(() => (window.pick = ['notes.md', 'other.markdown']))
  await inSidebar('Add files to Reading').click()

  const text = page.locator('.markdown')
  await text.getByRole('heading', { name: 'Week 1' }).waitFor()
  await shot('d1-light')
  assert.equal(await text.getByText('title: Notes').count(), 0, 'front matter is hidden')
  assert.equal(await text.getByRole('checkbox').count(), 2)
  assert.equal(await text.getByRole('cell', { name: 'Ağaç' }).count(), 1)
  await text.getByText('Picture: A chart').waitFor()
  assert.equal(await text.locator('script, iframe, [onerror]').count(), 0)
  assert.equal(await text.locator('a', { hasText: 'Bad' }).count(), 0)
  assert.equal(await page.evaluate(() => window.hacked), undefined)
  assert.equal(visits, 0, 'nothing is loaded from the internet')

  // Links inside the file, and the place after a reload.
  const seen = (name) => text.getByRole('heading', { name }).evaluate((h) => h.getBoundingClientRect().top < innerHeight)
  assert.equal(await seen('The end'), false)
  await text.getByRole('link', { name: 'Jump' }).click()
  await until(() => seen('The end'), 'the link leads to the end')
  await page.waitForTimeout(400)
  await page.reload()
  await text.waitFor()
  assert.equal(await seen('The end'), true, 'reopens at the same place')

  // Its own light and dark, and a text size.
  const color = () => text.evaluate((el) => getComputedStyle(el).color)
  await button('Switch to dark mode').click()
  await until(async () => (await color()) === 'rgb(240, 240, 240)', 'dark with the app')
  await page.locator('.markdown').evaluate((el) => (el.closest('[tabindex]').scrollTop = 0))
  await shot('d2-dark')
  await button('Show this document in light mode').click()
  await until(async () => (await color()) === 'rgb(26, 26, 26)', 'light on its own')
  await shot('d3-light-in-dark')

  // Editing: spaces work, the draft survives a reload, and saving keeps Windows line ends.
  await button('Edit').click()
  const box = page.getByRole('textbox', { name: 'Text of notes.md' })
  await box.press('Control+Home')
  await box.press('Control+ArrowRight')
  await box.fill((await box.inputValue()).replace('# Week 1', '# Week one'))
  await box.press('Control+End')
  await page.keyboard.type('New last line')
  await shot('d4-edit')
  await page.getByText('Unsaved changes').waitFor()
  await page.waitForTimeout(300)
  assert.equal(await onDisk('notes.md'), notes, 'the file is untouched before saving')
  await page.reload()
  await text.getByRole('heading', { name: 'Week one' }).waitFor()
  await page.getByText('Unsaved changes').waitFor()
  await page.keyboard.press('Control+s')
  await button('Save to original').click()
  await page.getByText('Unsaved changes').waitFor({ state: 'detached' })
  assert.equal(await onDisk('notes.md'), notes.replace('# Week 1', '# Week one') + 'New last line')

  // A file changed elsewhere is not overwritten.
  await button('Edit').click()
  await box.press('Control+End')
  await page.keyboard.type(' mine')
  await putFile('notes.md', Buffer.from('theirs'))
  await button('Save').click()
  await button('Save to original').click()
  await page.getByRole('alert').getByText('Another program changed this file').waitFor()
  assert.equal(await onDisk('notes.md'), 'theirs')
  errors.length = 0

  // A copy joins the group, and the original shows what is on disk.
  await button('Save a copy').click()
  await page.getByRole('heading', { name: 'notes (copy).md' }).waitFor()
  await text.getByRole('heading', { name: 'Week one' }).waitFor()
  assert.ok((await onDisk('notes (copy).md')).endsWith(' mine'))
  await inSidebar('notes').click()
  await text.getByText('theirs').waitFor()
  assert.equal(await page.getByText('Unsaved changes').count(), 0)

  // Linked folders bring Markdown too, but not from code libraries.
  await putFile('plan.md', Buffer.from('# Plan'), 'semester')
  await page.evaluate(async () => {
    const semester = await (await navigator.storage.getDirectory()).getDirectoryHandle('semester')
    const inner = await semester.getDirectoryHandle('node_modules', { create: true })
    await inner.getFileHandle('readme.md', { create: true })
  })
  await page.getByRole('navigation').getByRole('region', { name: 'Reading' }).hover()
  await inSidebar('Edit Reading').click()
  await button('Link a folder').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await inSidebar('plan').waitFor()
  assert.equal(await page.getByRole('navigation').getByText('node_modules').count(), 0)

  assert.equal(visits, 0)
  assert.deepEqual(errors, [])
  console.log('All Markdown checks passed')
} catch (error) {
  await shot('d-failure')
  console.error('Page errors:', errors)
  throw error
} finally {
  await close()
  outside.close()
}
