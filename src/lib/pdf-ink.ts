/**
 * Reads and writes our drawings as standard PDF annotations: ink, square and circle.
 * Other PDF apps show them, and we can find and edit them again later.
 */
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFRef, PDFString } from '@cantoo/pdf-lib'
import { HIGHLIGHTER_OPACITY, isShape, toPath, type Kind, type Point, type Stroke } from './strokes'

/** Page number (from 0) to the strokes on it. */
export type PageStrokes = Record<number, Stroke[]>

/** pdf.js viewport transform: PDF page space to on-screen page space at 100%. */
export type Matrix = number[]

const ID_PREFIX = 'local-notebook:'
const PRESSURE_KEY = PDFName.of('LNPressure')
const HIGHLIGHTER_KEY = PDFName.of('LNHighlighter')
const SHAPES: Record<string, Kind> = { '/Square': 'rectangle', '/Circle': 'ellipse' }

const apply = ([a, b, c, d, e, f]: Matrix, x: number, y: number): [number, number] => [
  a * x + c * y + e,
  b * x + d * y + f,
]

function invert([a, b, c, d, e, f]: Matrix): Matrix {
  const det = a * d - b * c
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det]
}

const scaleOf = ([a, b]: Matrix) => Math.hypot(a, b)

/** Moves strokes between page space and screen space. */
export function transformStroke(stroke: Stroke, matrix: Matrix): Stroke {
  return {
    ...stroke,
    size: stroke.size * scaleOf(matrix),
    points: stroke.points.map(([x, y, p]): Point => [...apply(matrix, x, y), p]),
  }
}

const numbers = (array: PDFArray | undefined) =>
  array ? array.asArray().map((v) => (v instanceof PDFNumber ? v.asNumber() : 0)) : []

function readStroke(annot: PDFDict): Stroke | null {
  const name = annot.lookup(PDFName.of('NM'))
  if (!(name instanceof PDFString || name instanceof PDFHexString)) return null
  const id = name.decodeText()
  if (!id.startsWith(ID_PREFIX)) return null

  const pressure = numbers(annot.lookupMaybe(PRESSURE_KEY, PDFArray))
  const rgb = numbers(annot.lookupMaybe(PDFName.of('C'), PDFArray))
  const size = annot.lookupMaybe(PDFName.of('BS'), PDFDict)?.lookupMaybe(PDFName.of('W'), PDFNumber)?.asNumber() ?? 2
  const shape = SHAPES[String(annot.get(PDFName.of('Subtype')))]

  let points: Point[] = []
  if (shape) {
    // The annotation's box includes the line, so the corners sit half a line width inside it.
    const [x1, y1, x2, y2] = numbers(annot.lookupMaybe(PDFName.of('Rect'), PDFArray))
    points = [[x1 + size / 2, y1 + size / 2, 0.5], [x2 - size / 2, y2 - size / 2, 0.5]]
  } else {
    const coords = numbers(annot.lookupMaybe(PDFName.of('InkList'), PDFArray)?.lookupMaybe(0, PDFArray))
    for (let i = 0; i + 1 < coords.length; i += 2) points.push([coords[i], coords[i + 1], pressure[i / 2] ?? 0.5])
  }
  if (points.length === 0) return null
  return {
    id: id.slice(ID_PREFIX.length),
    kind: shape ?? (annot.has(HIGHLIGHTER_KEY) ? 'highlighter' : 'pen'),
    color: '#' + [0, 1, 2].map((i) => Math.round((rgb[i] ?? 0) * 255).toString(16).padStart(2, '0')).join(''),
    size,
    simulated: pressure.length === 0,
    points,
  }
}

function takeStrokes(doc: PDFDocument): PageStrokes {
  const strokes: PageStrokes = {}
  doc.getPages().forEach((page, index) => {
    const refs = page.node.Annots()?.asArray() ?? []
    for (const ref of [...refs]) {
      if (!(ref instanceof PDFRef)) continue
      const annot = doc.context.lookup(ref)
      const stroke = annot instanceof PDFDict ? readStroke(annot) : null
      if (!stroke) continue
      ;(strokes[index] ??= []).push(stroke)
      page.node.removeAnnot(ref)
      const look = (annot as PDFDict).lookupMaybe(PDFName.of('AP'), PDFDict)?.get(PDFName.of('N'))
      if (look instanceof PDFRef) doc.context.delete(look)
      doc.context.delete(ref)
    }
  })
  return strokes
}

const open = (bytes: Uint8Array) => PDFDocument.load(bytes, { password: '', updateMetadata: false })

/**
 * Splits a PDF into the document without our strokes, and the strokes in PDF page space.
 */
export async function extractStrokes(bytes: Uint8Array) {
  const doc = await open(bytes)
  const strokes = takeStrokes(doc)
  return { bytes: Object.keys(strokes).length ? await doc.save() : bytes, strokes }
}

const f = (v: number) => String(Math.round(v * 1000) / 1000)

function writeStroke(doc: PDFDocument, pageIndex: number, stroke: Stroke) {
  const path = toPath(stroke)
  if (!path) return
  const page = doc.getPage(pageIndex)
  const rgb = [1, 3, 5].map((i) => parseInt(stroke.color.slice(i, i + 2), 16) / 255)
  const highlighter = stroke.kind === 'highlighter'
  const shape = isShape(stroke)

  let [x, y] = path.start
  const xs = shape ? stroke.points.map((p) => p[0]) : [x]
  const ys = shape ? stroke.points.map((p) => p[1]) : [y]
  const ops = [`${rgb.map(f).join(' ')} ${path.paint === 'fill' ? 'rg' : 'RG'}`]
  if (highlighter) ops.push('/Highlighter gs')
  if (path.paint === 'line') ops.push(`${f(stroke.size)} w`, shape ? '0 J 0 j' : '1 J 1 j')
  ops.push(`${f(x)} ${f(y)} m`)
  for (const { control: c, end: e } of path.curves) {
    // PDF has cubic curves only, so raise each quadratic curve by one degree.
    const cubic = [x + (2 / 3) * (c[0] - x), y + (2 / 3) * (c[1] - y), e[0] + (2 / 3) * (c[0] - e[0]), e[1] + (2 / 3) * (c[1] - e[1]), ...e]
    ops.push(`${cubic.map(f).join(' ')} c`)
    if (!shape) {
      xs.push(c[0], e[0])
      ys.push(c[1], e[1])
    }
    ;[x, y] = e
  }
  ops.push(path.paint === 'fill' ? 'f' : path.closed ? 's' : 'S')
  const edge = path.paint === 'fill' ? 1 : stroke.size / 2
  const box = [Math.min(...xs) - edge, Math.min(...ys) - edge, Math.max(...xs) + edge, Math.max(...ys) + edge]

  const see = { Type: 'ExtGState', CA: HIGHLIGHTER_OPACITY, BM: 'Multiply' }
  const look = doc.context.register(
    doc.context.stream(ops.join('\n'), {
      Type: 'XObject',
      Subtype: 'Form',
      BBox: box,
      Resources: highlighter ? { ExtGState: { Highlighter: see } } : {},
    }),
  )
  const annot = doc.context.obj({
    Type: 'Annot',
    Subtype: stroke.kind === 'rectangle' ? 'Square' : stroke.kind === 'ellipse' ? 'Circle' : 'Ink',
    F: 4, // print
    Rect: box,
    C: rgb,
    BS: { W: stroke.size },
    AP: { N: look },
    P: page.ref,
  })
  if (!shape) annot.set(PDFName.of('InkList'), doc.context.obj([stroke.points.flatMap(([px, py]) => [px, py])]))
  if (highlighter) {
    annot.set(HIGHLIGHTER_KEY, doc.context.obj(true))
    annot.set(PDFName.of('CA'), doc.context.obj(HIGHLIGHTER_OPACITY))
  }
  annot.set(PDFName.of('NM'), PDFString.of(ID_PREFIX + stroke.id))
  if (!stroke.simulated && !shape) annot.set(PRESSURE_KEY, doc.context.obj(stroke.points.map((p) => p[2])))
  page.node.addAnnot(doc.context.register(annot))
}

/**
 * Returns the PDF with exactly the given strokes on it, replacing any we saved before.
 * Strokes are in screen space; `matrices` holds each page's viewport transform.
 */
export async function writeStrokes(bytes: Uint8Array, strokes: PageStrokes, matrices: Matrix[]) {
  const doc = await open(bytes)
  takeStrokes(doc)
  for (const [key, list] of Object.entries(strokes)) {
    if (list.length === 0) continue
    const index = Number(key)
    if (index >= doc.getPageCount()) {
      throw new Error('This PDF changed on your PC and now has fewer pages than your drawings need. Nothing was saved.')
    }
    const toPage = invert(matrices[index])
    for (const stroke of list) writeStroke(doc, index, transformStroke(stroke, toPage))
  }
  return doc.save()
}
