import { getStroke } from 'perfect-freehand'

export type Point = [x: number, y: number, pressure: number]

export type Kind = 'pen' | 'highlighter' | 'rectangle' | 'ellipse'

export type Stroke = {
  id: string
  /** Missing on pen strokes made before there were other tools. */
  kind?: Kind
  color: string
  size: number
  /** True when the device reports no real pressure (mouse, finger). */
  simulated: boolean
  /** The line drawn, or two opposite corners for a rectangle or ellipse. */
  points: Point[]
}

type XY = [number, number]

/** What to paint: a start point followed by quadratic curves, either filled or drawn as a line. */
export type Path = { start: XY; curves: { control: XY; end: XY }[]; paint: 'fill' | 'line'; closed: boolean }

export const HIGHLIGHTER_OPACITY = 0.4

const mid = (a: number[], b: number[]): XY => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]

export const isShape = (stroke: Stroke) => stroke.kind === 'rectangle' || stroke.kind === 'ellipse'

function penPath(stroke: Stroke): Path | null {
  const pts = getStroke(stroke.points, {
    size: stroke.size,
    thinning: 0.4,
    smoothing: 0.5,
    streamline: 0.35,
    simulatePressure: stroke.simulated,
    last: true,
  })
  if (pts.length < 3) return null
  return {
    start: mid(pts[pts.length - 1], pts[0]),
    curves: pts.map((p, i) => ({
      control: [p[0], p[1]],
      end: mid(p, pts[(i + 1) % pts.length]),
    })),
    paint: 'fill',
    closed: true,
  }
}

function highlighterPath({ points }: Stroke): Path {
  const xy = points.map(([x, y]): XY => [x, y])
  const last = xy[xy.length - 1]
  return {
    start: xy[0],
    curves: [
      ...xy.slice(1, -1).map((p, i) => ({ control: p, end: mid(p, xy[i + 2]) })),
      { control: last, end: last },
    ],
    paint: 'line',
    closed: false,
  }
}

function rectanglePath({ points: [[x1, y1], [x2, y2]] }: Stroke): Path {
  const corners: XY[] = [[x1, y1], [x2, y1], [x2, y2], [x1, y2]]
  return {
    start: corners[0],
    curves: corners.map((c, i) => {
      const next = corners[(i + 1) % 4]
      return { control: mid(c, next), end: next }
    }),
    paint: 'line',
    closed: true,
  }
}

const ARCS = 16

function ellipsePath({ points: [a, b] }: Stroke): Path {
  const [cx, cy] = mid(a, b)
  const rx = Math.abs(a[0] - b[0]) / 2
  const ry = Math.abs(a[1] - b[1]) / 2
  const step = (Math.PI * 2) / ARCS
  const at = (angle: number, reach = 1): XY => [cx + rx * reach * Math.cos(angle), cy + ry * reach * Math.sin(angle)]
  return {
    start: at(0),
    curves: Array.from({ length: ARCS }, (_, i) => ({
      control: at((i + 0.5) * step, 1 / Math.cos(step / 2)),
      end: at((i + 1) * step),
    })),
    paint: 'line',
    closed: true,
  }
}

export function toPath(stroke: Stroke): Path | null {
  if (stroke.kind === 'highlighter') return highlighterPath(stroke)
  if (stroke.kind === 'rectangle') return rectanglePath(stroke)
  if (stroke.kind === 'ellipse') return ellipsePath(stroke)
  return penPath(stroke)
}

const n = (v: number) => v.toFixed(2)

const svgCache = new WeakMap<Stroke, string>()

export function svgPath(stroke: Stroke): string {
  const cached = svgCache.get(stroke)
  if (cached !== undefined) return cached
  const path = toPath(stroke)
  const d = path
    ? `M${n(path.start[0])} ${n(path.start[1])}` +
      path.curves.map(({ control: c, end: e }) => `Q${n(c[0])} ${n(c[1])} ${n(e[0])} ${n(e[1])}`).join('') +
      (path.closed ? 'Z' : '')
    : ''
  svgCache.set(stroke, d)
  return d
}

function distanceToSegment(px: number, py: number, a: number[], b: number[]) {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len = dx * dx + dy * dy
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / len))
  return Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy)
}

export function hitsStroke(stroke: Stroke, x: number, y: number, radius: number): boolean {
  const reach = radius + stroke.size / 2
  let points: number[][] = stroke.points
  if (isShape(stroke)) {
    const { start, curves } = toPath(stroke)!
    points = [start, ...curves.map((c) => c.end)]
  }
  return points.some((p, i) => distanceToSegment(x, y, points[Math.max(0, i - 1)], p) <= reach)
}

export function boundsOf(strokes: Stroke[]) {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const { points } of strokes) {
    for (const [x, y] of points) {
      left = Math.min(left, x)
      top = Math.min(top, y)
      right = Math.max(right, x)
      bottom = Math.max(bottom, y)
    }
  }
  return { left, top, right, bottom }
}
