import { degrees, PDFDocument } from '@cantoo/pdf-lib'
import { getDocument, type PDFPageProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { describe, expect, it } from 'vitest'
import { extractStrokes, transformStroke, writeStrokes } from '../src/lib/pdf-ink'
import { hitsStroke, isShape, type Stroke } from '../src/lib/strokes'

const stroke = (over: Partial<Stroke> = {}): Stroke => ({
  id: 'a',
  color: '#d23b4b',
  size: 4,
  simulated: true,
  points: [[50, 60, 0.5], [80, 90, 0.5], [120, 70, 0.5]],
  ...over,
})

const corners = ({ points: [a, b] }: Stroke) => [
  Math.min(a[0], b[0]),
  Math.min(a[1], b[1]),
  Math.max(a[0], b[0]),
  Math.max(a[1], b[1]),
]

async function makePdf(rotation = 0) {
  const doc = await PDFDocument.create()
  for (let i = 0; i < 2; i++) {
    const page = doc.addPage([400, 600])
    page.drawText(`Page ${i + 1}`, { x: 40, y: 500 })
    page.setCropBox(10, 20, 380, 560)
    page.setRotation(degrees(rotation))
  }
  return doc.save()
}

async function openPages(bytes: Uint8Array) {
  const doc = await getDocument({ data: bytes.slice(), verbosity: 0 }).promise
  return Promise.all([1, 2].map((n) => doc.getPage(n)))
}
const matrices = (pages: PDFPageProxy[]) => pages.map((p) => p.getViewport({ scale: 1 }).transform)

describe('strokes in a PDF', () => {
  it.each([0, 90, 180, 270])('come back in the same place on a page rotated by %i degrees', async (rotation) => {
    const pdf = await makePdf(rotation)
    const m = matrices(await openPages(pdf))
    const pen = stroke({ id: 'b', simulated: false, points: [[10, 10, 0.2], [30, 40, 0.9]] })
    const drawn = [
      stroke({ kind: 'pen' }),
      pen,
      stroke({ id: 'h', kind: 'highlighter', size: 15 }),
      stroke({ id: 'r', kind: 'rectangle', points: [[50, 60, 0.5], [150, 100, 0.5]] }),
      stroke({ id: 'e', kind: 'ellipse', points: [[50, 60, 0.5], [150, 100, 0.5]] }),
    ]
    const saved = await writeStrokes(pdf, { 1: drawn }, m)
    const { strokes } = await extractStrokes(saved)

    expect(Object.keys(strokes)).toEqual(['1'])
    const back = strokes[1].map((s) => transformStroke(s, m[1]))
    expect(back).toHaveLength(drawn.length)
    drawn.forEach((want, i) => {
      expect(back[i]).toMatchObject({ id: want.id, kind: want.kind ?? 'pen', color: want.color, simulated: want.simulated })
      expect(back[i].size).toBeCloseTo(want.size)
      // A rotated page may name a shape's opposite corners the other way round.
      const flat = (s: Stroke) => (isShape(s) ? corners(s) : s.points.flat())
      flat(want).forEach((v, k) => expect(flat(back[i])[k]).toBeCloseTo(v))
    })
  })

  it('are standard ink annotations that other readers see', async () => {
    const pdf = await makePdf()
    const saved = await writeStrokes(pdf, { 0: [stroke()] }, matrices(await openPages(pdf)))
    const annotations = await (await openPages(saved))[0].getAnnotations()
    expect(annotations).toHaveLength(1)
    expect(annotations[0]).toMatchObject({ subtype: 'Ink', hasAppearance: true })
  })

  it('are saved as the matching annotation type', async () => {
    const pdf = await makePdf()
    const shapes = (['rectangle', 'ellipse', 'highlighter'] as const).map((kind) =>
      stroke({ id: kind, kind, points: [[50, 60, 0.5], [150, 100, 0.5]] }),
    )
    const saved = await writeStrokes(pdf, { 0: shapes }, matrices(await openPages(pdf)))
    const annotations = await (await openPages(saved))[0].getAnnotations()
    expect(annotations.map((a) => a.subtype)).toEqual(['Square', 'Circle', 'Ink'])
  })

  it('are replaced, not stacked, when saving again', async () => {
    const pdf = await makePdf()
    const m = matrices(await openPages(pdf))
    const once = await writeStrokes(pdf, { 0: [stroke()], 1: [stroke({ id: 'b' })] }, m)
    const twice = await writeStrokes(once, { 0: [stroke({ id: 'c' })] }, m)
    const { strokes, bytes } = await extractStrokes(twice)
    expect(strokes[0].map((s) => s.id)).toEqual(['c'])
    expect(strokes[1]).toBeUndefined()
    expect(await (await openPages(bytes))[0].getAnnotations()).toHaveLength(0)
  })

  it('refuses to drop strokes when pages are gone', async () => {
    const pdf = await makePdf()
    await expect(writeStrokes(pdf, { 5: [stroke()] }, [])).rejects.toThrow('fewer pages')
  })

  it('work on a PDF that only restricts editing', async () => {
    const doc = await PDFDocument.load(await makePdf())
    doc.encrypt({ userPassword: '', ownerPassword: 'teacher' })
    const locked = await doc.save()
    const m = matrices(await openPages(locked))
    const saved = await writeStrokes(locked, { 0: [stroke()] }, m)
    const page = (await openPages(saved))[0]
    expect((await page.getTextContent()).items).toMatchObject([{ str: 'Page 1' }])
    expect(await page.getAnnotations()).toHaveLength(1)
  })
})

describe('eraser', () => {
  it('hits the line between points and misses elsewhere', () => {
    expect(hitsStroke(stroke(), 65, 75, 2)).toBe(true)
    expect(hitsStroke(stroke(), 65, 120, 2)).toBe(false)
  })
  it.each(['rectangle', 'ellipse'] as const)('hits the line of a %s, not its inside', (kind) => {
    const shape = stroke({ kind, points: [[0, 0, 0.5], [100, 60, 0.5]] })
    expect(hitsStroke(shape, 50, 0, 2)).toBe(true)
    expect(hitsStroke(shape, 0, 30, 2)).toBe(true)
    expect(hitsStroke(shape, 50, 30, 2)).toBe(false)
  })
  it('hits a single dot', () => {
    expect(hitsStroke(stroke({ points: [[5, 5, 0.5]] }), 6, 6, 2)).toBe(true)
  })
})
