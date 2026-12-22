/** Draws the app icons from public/favicon.svg. Run it again after changing the logo: node scripts/make-icons.mjs */
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'

const logo = readFileSync('public/favicon.svg', 'utf8')
const browser = await chromium.launch({
  channel: process.env.CHROME_PATH ? undefined : 'chrome',
  executablePath: process.env.CHROME_PATH,
})
const draw = async (name, size, style = '') => {
  const page = await browser.newPage({ viewport: { width: size, height: size } })
  await page.setContent(`<style>body{margin:0}svg{display:block;width:100vw;height:100vh;box-sizing:border-box}${style}</style>${logo}`)
  await page.screenshot({ path: `public/${name}.png`, omitBackground: true })
  await page.close()
}
await draw('icon-192', 192)
await draw('icon-512', 512)
// Phones and some systems cut icons to their own shape, so this one fills the square and keeps the logo in the middle.
await draw('icon-maskable-512', 512, 'svg{background:#111;padding:10vw}rect:first-child{stroke:none}')
await browser.close()
