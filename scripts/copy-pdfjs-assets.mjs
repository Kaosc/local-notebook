// pdf.js loads these at runtime (CJK character maps, standard fonts, image decoders).
import { cpSync, rmSync } from 'node:fs'

rmSync('public/pdfjs', { recursive: true, force: true })
for (const dir of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  cpSync(`node_modules/pdfjs-dist/${dir}`, `public/pdfjs/${dir}`, { recursive: true })
}
