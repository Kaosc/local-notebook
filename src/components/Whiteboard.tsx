import { Scan } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { getBoard, setBoard, type Board } from '../lib/store'
import type { Stroke } from '../lib/strokes'
import { useHistory } from '../lib/use-history'
import { DrawLayer, type Pen } from './DrawLayer'
import { Header } from './Header'
import { Toolbar } from './Toolbar'

type Props = {
  board: Board
  pen: Pen
  setPen: (change: Partial<Pen>) => void
  dark: boolean
  toggleDark: () => void
}

export function Whiteboard(props: Props) {
  const [strokes, setStrokes] = useState<Stroke[] | null>(null)
  useEffect(() => {
    let current = true
    getBoard(props.board.id).then((s) => current && setStrokes(s))
    return () => {
      current = false
    }
  }, [props.board.id])
  return strokes ? <BoardEditor {...props} initial={strokes} /> : <section className="flex-1" />
}

type View = { x: number; y: number; zoom: number }

function BoardEditor({ board, pen, setPen, dark, toggleDark, initial }: Props & { initial: Stroke[] }) {
  const history = useHistory(initial)
  const { value: strokes, commit } = history
  const [view, setView] = useState<View>({ x: 0, y: 0, zoom: 1 })
  const [size, setSize] = useState({ width: 1, height: 1 })
  const area = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (strokes !== initial) setBoard(board.id, strokes).catch(console.error)
  }, [strokes, initial, board.id])

  useLayoutEffect(() => {
    const el = area.current!
    const measure = () => setSize({ width: el.clientWidth, height: el.clientHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const zoomAt = useCallback((change: (zoom: number) => number, px: number, py: number) => {
    setView((v) => {
      const zoom = Math.min(5, Math.max(0.1, change(v.zoom)))
      return { zoom, x: v.x + px / v.zoom - px / zoom, y: v.y + py / v.zoom - py / zoom }
    })
  }, [])

  useEffect(() => {
    const el = area.current!
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const box = el.getBoundingClientRect()
      if (e.ctrlKey || e.metaKey) {
        zoomAt((z) => z * Math.exp(-e.deltaY * 0.002), e.clientX - box.left, e.clientY - box.top)
      } else setView((v) => ({ ...v, x: v.x + e.deltaX / v.zoom, y: v.y + e.deltaY / v.zoom }))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomAt])

  const onAdd = useCallback((stroke: Stroke) => commit((s) => [...s, stroke]), [commit])
  const onErase = useCallback((ids: Set<string>) => commit((s) => s.filter((x) => !ids.has(x.id))), [commit])
  const onPan = useCallback(
    (dx: number, dy: number) => setView((v) => ({ ...v, x: v.x - dx / v.zoom, y: v.y - dy / v.zoom })),
    [],
  )

  const fit = () => {
    if (!strokes.length) return setView({ x: 0, y: 0, zoom: 1 })
    let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity]
    for (const s of strokes) {
      for (const [x, y] of s.points) {
        left = Math.min(left, x)
        top = Math.min(top, y)
        right = Math.max(right, x)
        bottom = Math.max(bottom, y)
      }
    }
    const margin = 40
    const zoom = Math.max(
      0.1,
      Math.min(2, size.width / (right - left + margin * 2), size.height / (bottom - top + margin * 2)),
    )
    setView({
      zoom,
      x: (left + right) / 2 - size.width / zoom / 2,
      y: (top + bottom) / 2 - size.height / zoom / 2,
    })
  }

  return (
    <section className="flex min-w-0 flex-1 flex-col">
      <Header
        title={board.name}
        note="Saved in this browser as you draw"
        dark={dark}
        toggleDark={toggleDark}
        zoom={{
          value: view.zoom,
          set: (zoom) => zoomAt(() => zoom, size.width / 2, size.height / 2),
          fits: [{ label: 'Fit drawing', icon: <Scan size={19} />, run: fit }],
        }}
      />
      <div className="flex min-h-0 flex-1">
        <div ref={area} className="paper relative min-w-0 flex-1 overflow-hidden bg-white">
          <DrawLayer
            strokes={strokes}
            pen={pen}
            viewBox={`${view.x} ${view.y} ${size.width / view.zoom} ${size.height / view.zoom}`}
            onAdd={onAdd}
            onErase={onErase}
            onPan={onPan}
          />
        </div>
        <Toolbar pen={pen} setPen={setPen} {...history} />
      </div>
    </section>
  )
}
