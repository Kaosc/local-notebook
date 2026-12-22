import { Circle, Eraser, Hand, Highlighter, Palette, Pen as PenIcon, Redo2, Square, Undo2 } from 'lucide-react'
import { useEffect } from 'react'
import type { Pen, Tool } from './DrawLayer'
import { IconButton } from './ui'

const COLORS = [
  ['Black', '#1c1c1c'],
  ['Blue', '#2446b8'],
  ['Red', '#d2283c'],
  ['Green', '#1c8a4b'],
  ['Orange', '#e07800'],
] as const
const HIGHLIGHTS = [
  ['Yellow', '#ffe100'],
  ['Green', '#5fe36a'],
  ['Pink', '#ff7ab8'],
  ['Blue', '#5cc8ff'],
  ['Orange', '#ffa83d'],
] as const
const SIZES = [
  ['Extra thin', 0.75],
  ['Thin', 1.5],
  ['Medium', 3],
  ['Thick', 6],
] as const
/** Lines of 0.75 and 1.5 would look the same at this scale. */
const ICON_HEIGHTS = [1, 2.5, 4, 7]
const TOOLS: [Tool, string, typeof PenIcon][] = [
  ['pen', 'Pen (B)', PenIcon],
  ['highlighter', 'Highlighter (L)', Highlighter],
  ['rectangle', 'Rectangle (R)', Square],
  ['ellipse', 'Circle (C)', Circle],
  ['eraser', 'Eraser (E)', Eraser],
  ['hand', 'Move (H, or hold Space)', Hand],
]
const KEYS: Record<string, Tool> = {
  b: 'pen',
  l: 'highlighter',
  r: 'rectangle',
  c: 'ellipse',
  e: 'eraser',
  h: 'hand',
}

type Props = {
  pen: Pen
  setPen: (change: Partial<Pen>) => void
  undo: () => void
  redo: () => void
  canUndo: boolean
  canRedo: boolean
}

export function Toolbar({ pen, setPen, undo, redo, canUndo, canRedo }: Props) {
  const highlighting = pen.tool === 'highlighter'
  const colors = highlighting ? HIGHLIGHTS : COLORS
  const current = highlighting ? pen.highlight : pen.color
  const custom = !colors.some(([, c]) => c === current)
  // Picking a color or size while erasing or moving goes back to the pen.
  const tool = pen.tool === 'eraser' || pen.tool === 'hand' ? 'pen' : pen.tool
  const setColor = (color: string) => setPen(highlighting ? { highlight: color } : { color, tool })

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || document.querySelector('dialog[open]')) return
      const key = e.key.toLowerCase()
      if (e.ctrlKey || e.metaKey) {
        if (key !== 'z' && key !== 'y') return
        e.preventDefault()
        if (key === 'y' || e.shiftKey) redo()
        else undo()
        return
      }
      if (e.altKey) return
      const size = SIZES[Number(key) - 1]
      if (KEYS[key]) setPen({ tool: KEYS[key] })
      else if (size) setPen({ size: size[1], tool })
      else if (key === 'f') setColor(colors[(colors.findIndex(([, c]) => c === current) + 1) % colors.length][1])
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <div
      role="toolbar"
      aria-label="Drawing tools"
      aria-orientation="vertical"
      className="sheet flex w-13 shrink-0 flex-col items-center overflow-y-auto bg-toolbar py-1.5"
    >
      {TOOLS.map(([id, label, Icon]) => (
        <IconButton key={id} label={label} active={pen.tool === id} onClick={() => setPen({ tool: id })}>
          <Icon size={19} />
        </IconButton>
      ))}
      <hr className="my-1 w-7 border-line" />
      {colors.map(([name, color]) => (
        <IconButton key={color} label={name} onClick={() => setColor(color)}>
          <Swatch color={color} selected={current === color} highlight={highlighting} />
        </IconButton>
      ))}
      <label
        title="Pick any color (F goes through the ones above)"
        className="relative grid size-9 shrink-0 cursor-pointer place-items-center rounded-md focus-within:outline-2 focus-within:outline-ink hover:bg-line/60"
      >
        {custom ? (
          <Swatch color={current} selected highlight={highlighting} />
        ) : (
          <Palette size={19} />
        )}
        <input
          type="color"
          aria-label="Pick any color"
          value={current}
          onChange={(e) => setColor(e.target.value)}
          className="absolute inset-0 size-full cursor-pointer opacity-0"
        />
      </label>
      <hr className="my-1 w-7 border-line" />
      {SIZES.map(([name, size], i) => (
        <IconButton
          key={size}
          label={`${name} (${i + 1})`}
          active={pen.size === size}
          onClick={() => setPen({ size, tool })}
        >
          <span className="w-5 rounded-full bg-current" style={{ height: ICON_HEIGHTS[i] }} />
        </IconButton>
      ))}
      <hr className="my-1 w-7 border-line" />
      <IconButton label="Undo (Ctrl+Z)" disabled={!canUndo} onClick={undo}>
        <Undo2 size={19} />
      </IconButton>
      <IconButton label="Redo (Ctrl+Y)" disabled={!canRedo} onClick={redo}>
        <Redo2 size={19} />
      </IconButton>
    </div>
  )
}

/** Shows the color as it looks on the page, so pen colors follow dark mode. The ring does not. */
function Swatch({ color, selected, highlight }: { color: string; selected: boolean; highlight: boolean }) {
  return (
    <span className={`rounded-full ring-1 ring-muted/50 ${selected ? 'outline-2 outline-offset-2 outline-ink' : ''}`}>
      <span className={`block size-5 rounded-full ${highlight ? '' : 'paper'}`} style={{ background: color }} />
    </span>
  )
}
