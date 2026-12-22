import { memo, useRef, useState, type PointerEvent } from 'react'
import { hitsStroke, strokePath, type Point, type Stroke } from '../lib/strokes'

export type Tool = 'pen' | 'eraser' | 'hand'
export type Pen = { tool: Tool; color: string; size: number }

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
    e.currentTarget.setPointerCapture(e.pointerId)
    const point = toPoint(e)
    action.current = { pointer: e.pointerId, kind, last: point, x: e.clientX, y: e.clientY }
    if (kind === 'pen') {
      drawing.current = {
        id: crypto.randomUUID(),
        color: pen.color,
        size: pen.size,
        simulated: e.pointerType !== 'pen',
        points: [point],
      }
      setLive(drawing.current)
    } else if (kind === 'eraser') erase(point, point)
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
    const events = e.nativeEvent.getCoalescedEvents?.() ?? []
    const points = (events.length ? events : [e.nativeEvent]).map(toPoint)
    drawing.current = { ...drawing.current!, points: [...drawing.current!.points, ...points] }
    setLive(drawing.current)
  }

  const end = (e: PointerEvent) => {
    const a = action.current
    if (!a || a.pointer !== e.pointerId) return
    action.current = null
    if (drawing.current) onAdd(drawing.current)
    if (erased.current.size) onErase(new Set(erased.current))
    drawing.current = null
    erased.current = NONE
    setLive(null)
    setHidden(NONE)
  }

  return (
    <svg
      ref={svg}
      viewBox={viewBox}
      preserveAspectRatio="none"
      data-testid="draw-layer"
      className="absolute inset-0 size-full touch-none"
      style={{ cursor: CURSORS[pen.tool] }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onContextMenu={(e) => e.preventDefault()}
    >
      {strokes.map((s) => (
        <path key={s.id} d={strokePath(s)} fill={s.color} opacity={hidden.has(s.id) ? 0.15 : 1} />
      ))}
      {live && <path d={strokePath(live)} fill={live.color} />}
    </svg>
  )
})

const circle = `<svg xmlns='http://www.w3.org/2000/svg' width='20' height='20'><circle cx='10' cy='10' r='8' fill='white' fill-opacity='.6' stroke='black'/></svg>`
const CURSORS: Record<Tool, string> = {
  pen: 'crosshair',
  eraser: `url("data:image/svg+xml,${encodeURIComponent(circle)}") 10 10, cell`,
  hand: 'grab',
}
