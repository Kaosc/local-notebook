import { memo, useRef, useState, type PointerEvent } from 'react'
import { HIGHLIGHTER_OPACITY, hitsStroke, isShape, svgPath, type Kind, type Point, type Stroke } from '../lib/strokes'

export type Tool = Kind | 'eraser' | 'hand'
/** The highlighter keeps a color of its own. */
export type Pen = { tool: Tool; color: string; highlight: string; size: number }

type Props = {
  strokes: Stroke[]
  pen: Pen
  viewBox: string
  onAdd: (stroke: Stroke) => void
  onErase: (ids: Set<string>) => void
  onPan: (dx: number, dy: number) => void
}

const ERASER_RADIUS = 8 // screen pixels
const PEN_ERASER_BUTTON = 32
const HIGHLIGHTER_WIDTH = 5 // times the pen size
const SMALLEST_SHAPE = 4 // screen pixels, so a stray click leaves nothing

/** Once a stylus is used, fingers scroll instead of drawing, so a resting palm leaves no marks. */
let stylusSeen = false

const NONE: ReadonlySet<string> = new Set()

type Action = { pointer: number; kind: Tool; last: Point; x: number; y: number }

export const DrawLayer = memo(function DrawLayer({ strokes, pen, viewBox, onAdd, onErase, onPan }: Props) {
  const svg = useRef<SVGSVGElement>(null)
  const action = useRef<Action | null>(null)
  const drawing = useRef<Stroke | null>(null)
  const erased = useRef<ReadonlySet<string>>(NONE)
  const [live, setLive] = useState<Stroke | null>(null)
  const [hidden, setHidden] = useState(NONE)

  const toPoint = (e: { clientX: number; clientY: number; pressure: number }): Point => {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse())
    return [p.x, p.y, e.pressure]
  }

  const erase = (from: Point, to: Point) => {
    const radius = ERASER_RADIUS / svg.current!.getScreenCTM()!.a
    const steps = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / radius))
    const ids = new Set(erased.current)
    for (let i = 1; i <= steps; i++) {
      const x = from[0] + ((to[0] - from[0]) * i) / steps
      const y = from[1] + ((to[1] - from[1]) * i) / steps
      for (const s of strokes) if (!ids.has(s.id) && hitsStroke(s, x, y, radius)) ids.add(s.id)
    }
    if (ids.size !== erased.current.size) {
      erased.current = ids
      setHidden(ids)
    }
  }

  const down = (e: PointerEvent) => {
    if (action.current || (e.button !== 0 && !(e.buttons & PEN_ERASER_BUTTON) && e.button !== 1)) return
    if (e.pointerType === 'pen') stylusSeen = true
    let kind = pen.tool
    if (e.button === 1 || (e.pointerType === 'touch' && stylusSeen)) kind = 'hand'
    else if (e.buttons & PEN_ERASER_BUTTON) kind = 'eraser'

    e.preventDefault()
    // Leave any text field, so tool shortcuts work again.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    e.currentTarget.setPointerCapture(e.pointerId)
    const point = toPoint(e)
    action.current = { pointer: e.pointerId, kind, last: point, x: e.clientX, y: e.clientY }
    if (kind === 'eraser') erase(point, point)
    else if (kind !== 'hand') {
      drawing.current = {
        id: crypto.randomUUID(),
        kind,
        color: kind === 'highlighter' ? pen.highlight : pen.color,
        size: kind === 'highlighter' ? pen.size * HIGHLIGHTER_WIDTH : pen.size,
        simulated: e.pointerType !== 'pen',
        points: [point],
      }
      setLive(drawing.current)
    }
  }

  const move = (e: PointerEvent) => {
    const a = action.current
    if (!a || a.pointer !== e.pointerId) return
    if (a.kind === 'hand') {
      onPan(e.clientX - a.x, e.clientY - a.y)
      a.x = e.clientX
      a.y = e.clientY
      return
    }
    if (a.kind === 'eraser') {
      const point = toPoint(e)
      erase(a.last, point)
      a.last = point
      return
    }
    if (isShape(drawing.current!)) {
      const [from] = drawing.current!.points
      drawing.current = { ...drawing.current!, points: [from, e.shiftKey ? square(from, toPoint(e)) : toPoint(e)] }
      setLive(drawing.current)
      return
    }
    const events = e.nativeEvent.getCoalescedEvents?.() ?? []
    const points = (events.length ? events : [e.nativeEvent]).map(toPoint)
    drawing.current = { ...drawing.current!, points: [...drawing.current!.points, ...points] }
    setLive(drawing.current)
  }

  const end = (e: PointerEvent) => {
    const a = action.current
    if (!a || a.pointer !== e.pointerId) return
    action.current = null
    const drawn = drawing.current
    if (drawn && !(isShape(drawn) && isTiny(drawn, SMALLEST_SHAPE / svg.current!.getScreenCTM()!.a))) onAdd(drawn)
    if (erased.current.size) onErase(new Set(erased.current))
    drawing.current = null
    erased.current = NONE
    setLive(null)
    setHidden(NONE)
  }

  const all = live && (!isShape(live) || live.points.length > 1) ? [...strokes, live] : strokes

  return (
    <>
      <svg
        viewBox={viewBox}
        preserveAspectRatio="none"
        className="highlights pointer-events-none absolute inset-0 size-full"
      >
        <Marks strokes={all} highlighter hidden={hidden} />
      </svg>
      <svg
        ref={svg}
        viewBox={viewBox}
        preserveAspectRatio="none"
        data-testid="draw-layer"
        className="paper absolute inset-0 size-full touch-none"
        style={{ cursor: CURSORS[pen.tool] }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onContextMenu={(e) => e.preventDefault()}
      >
        <Marks strokes={all} hidden={hidden} />
      </svg>
    </>
  )
})

/** Holding Shift gives a square or a circle. */
function square(from: Point, to: Point): Point {
  const side = Math.max(Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1]))
  return [from[0] + side * Math.sign(to[0] - from[0] || 1), from[1] + side * Math.sign(to[1] - from[1] || 1), to[2]]
}

function isTiny({ points: [a, b] }: Stroke, limit: number) {
  return !b || (Math.abs(a[0] - b[0]) < limit && Math.abs(a[1] - b[1]) < limit)
}

type MarksProps = { strokes: Stroke[]; highlighter?: boolean; hidden?: ReadonlySet<string> }

/** Highlighter marks go in a layer of their own, below everything else. */
export function Marks({ strokes, highlighter = false, hidden = NONE }: MarksProps) {
  return strokes
    .filter((s) => (s.kind === 'highlighter') === highlighter)
    .map((s) => <Mark key={s.id} stroke={s} faded={hidden.has(s.id)} />)
}

function Mark({ stroke, faded }: { stroke: Stroke; faded?: boolean }) {
  const d = svgPath(stroke)
  const opacity = faded ? 0.15 : stroke.kind === 'highlighter' ? HIGHLIGHTER_OPACITY : 1
  if (!stroke.kind || stroke.kind === 'pen') return <path d={d} fill={stroke.color} opacity={opacity} />
  const round = stroke.kind === 'highlighter' ? 'round' : undefined
  return (
    <path
      d={d}
      fill="none"
      stroke={stroke.color}
      strokeWidth={stroke.size}
      strokeLinecap={round}
      strokeLinejoin={round}
      opacity={opacity}
    />
  )
}

const circle = `<svg xmlns='http://www.w3.org/2000/svg' width='20' height='20'><circle cx='10' cy='10' r='8' fill='white' fill-opacity='.6' stroke='black'/></svg>`
const CURSORS: Record<Tool, string> = {
  pen: 'crosshair',
  highlighter: 'crosshair',
  rectangle: 'crosshair',
  ellipse: 'crosshair',
  eraser: `url("data:image/svg+xml,${encodeURIComponent(circle)}") 10 10, cell`,
  hand: 'grab',
}
