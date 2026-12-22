import { getStroke } from 'perfect-freehand'

export type Point = [x: number, y: number, pressure: number]

export type Stroke = {
  id: string
  color: string
  size: number
  /** True when the device reports no real pressure (mouse, finger). */
  simulated: boolean
  points: Point[]
}

type XY = [number, number]

/** A closed outline as a start point followed by quadratic curves. */
export type Outline = { start: XY; curves: { control: XY; end: XY }[] }

const mid = (a: number[], b: number[]): XY => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]

export function strokeOutline(stroke: Stroke): Outline | null {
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
  }
}

const n = (v: number) => v.toFixed(2)

const pathCache = new WeakMap<Stroke, string>()

export function strokePath(stroke: Stroke): string {
  const cached = pathCache.get(stroke)
  if (cached !== undefined) return cached
  const outline = strokeOutline(stroke)
  const path = outline
    ? `M${n(outline.start[0])} ${n(outline.start[1])}` +
      outline.curves
        .map(({ control: c, end: e }) => `Q${n(c[0])} ${n(c[1])} ${n(e[0])} ${n(e[1])}`)
        .join('') +
      'Z'
    : ''
  pathCache.set(stroke, path)
  return path
}

function distanceToSegment(px: number, py: number, a: Point, b: Point) {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len = dx * dx + dy * dy
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / len))
  return Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy)
}

export function hitsStroke(stroke: Stroke, x: number, y: number, radius: number): boolean {
  const reach = radius + stroke.size / 2
  const { points } = stroke
  return points.some((p, i) => distanceToSegment(x, y, points[Math.max(0, i - 1)], p) <= reach)
}
