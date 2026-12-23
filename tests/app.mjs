/**
 * Opens the built app in Chrome. Run `npm run build` first.
 * The system file pickers cannot be automated, so they are replaced with real file
 * handles from the browser's private file system. Everything after the picker is real.
 */
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'
import { preview } from 'vite'

export async function openApp(port) {
  mkdirSync('test-output', { recursive: true })
  const server = await preview({ preview: { port, strictPort: true } })
  const browser = await chromium.launch({
    ignoreDefaultArgs: ['--hide-scrollbars'],
    channel: process.env.CHROME_PATH ? undefined : 'chrome',
    executablePath: process.env.CHROME_PATH,
  })
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  await context.addInitScript(() => {
    if (window !== top) return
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
  await page.goto(`http://localhost:${port}/`)

  return {
    page,
    errors,
    close: async () => {
      await browser.close()
      await server.close()
    },
    shot: (name) => page.screenshot({ path: `test-output/${name}.png` }),
    button: (name, exact = true) => page.getByRole('button', { name, exact }),
    inSidebar: (name) => page.getByRole('navigation').getByRole('button', { name, exact: true }),
    renameGroup: async (from, to) => {
      const nav = page.getByRole('navigation')
      await nav.getByRole('button', { name: from, exact: true, expanded: true }).hover()
      await nav.getByRole('button', { name: `Edit ${from}`, exact: true }).click()
      await page.getByRole('dialog').getByLabel('Name').fill(to)
      await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click()
    },
    until: async (check, what) => {
      for (let i = 0; i < 50; i++) {
        if (await check()) return
        await page.waitForTimeout(100)
      }
      assert.fail(`Timed out: ${what}`)
    },
    /** Puts a file on the stand-in disk. */
    putFile: (name, bytes, folder) =>
      page.evaluate(
        async ([name, data, folder]) => {
          let dir = await navigator.storage.getDirectory()
          if (folder) dir = await dir.getDirectoryHandle(folder, { create: true })
          const w = await (await dir.getFileHandle(name, { create: true })).createWritable()
          await w.write(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)))
          await w.close()
        },
        [name, Buffer.from(bytes).toString('base64'), folder],
      ),
  }
}
