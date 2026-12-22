import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { Matrix } from './pdf-ink'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

export type PageInfo = { page: pdfjs.PDFPageProxy; width: number; height: number; matrix: Matrix }
export type OpenPdf = { pages: PageInfo[]; close: () => void }

const asset = (dir: string) => new URL(`pdfjs/${dir}/`, document.baseURI).href

export async function openPdf(bytes: Uint8Array): Promise<OpenPdf> {
  const task = pdfjs.getDocument({
    data: bytes.slice(), // pdf.js takes ownership of the buffer
    cMapUrl: asset('cmaps'),
    standardFontDataUrl: asset('standard_fonts'),
    wasmUrl: asset('wasm'),
    iccUrl: asset('iccs'),
  })
  const doc = await task.promise
  const pages = await Promise.all(
    Array.from({ length: doc.numPages }, async (_, i) => {
      const page = await doc.getPage(i + 1)
      const { width, height, transform } = page.getViewport({ scale: 1 })
      return { page, width, height, matrix: transform }
    }),
  )
  return { pages, close: () => void task.destroy() }
}
