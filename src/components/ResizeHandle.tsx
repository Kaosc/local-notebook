import { useRef } from 'react'

type Props = { width: number; min: number; max: number; initial: number; onChange: (width: number) => void }

/** The gap next to the sidebar. Drag it, use the arrow keys, or double-click to reset. */
export function ResizeHandle({ width, min, max, initial, onChange }: Props) {
  const grab = useRef<number | null>(null)
  const change = (next: number) => onChange(Math.round(Math.min(max, Math.max(min, next))))

  return (
    <div
      role="separator"
      aria-label="Sidebar width"
      aria-orientation="vertical"
      aria-valuenow={width}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      title="Drag to resize, double-click to reset"
      className="relative z-10 -mx-0.5 w-2.5 shrink-0 cursor-col-resize touch-none after:absolute after:inset-y-2 after:left-1 after:rounded-full after:w-0.5 hover:after:bg-muted/35 active:after:bg-muted/35"
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        grab.current = e.clientX - width
      }}
      onPointerMove={(e) => grab.current !== null && change(e.clientX - grab.current)}
      onPointerUp={() => (grab.current = null)}
      onPointerCancel={() => (grab.current = null)}
      onDoubleClick={() => change(initial)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') change(width - 16)
        if (e.key === 'ArrowRight') change(width + 16)
      }}
    />
  )
}
