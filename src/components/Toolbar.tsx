import { Eraser, Hand, Palette, Pen as PenIcon, Redo2, Undo2 } from 'lucide-react'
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
const SIZES = [
  ['Thin', 1.5],
  ['Medium', 3],
  ['Thick', 6],
] as const
const TOOLS: [Tool, string, typeof PenIcon][] = [
  ['pen', 'Pen (P)', PenIcon],
  ['eraser', 'Eraser (E)', Eraser],
  ['hand', 'Move (H)', Hand],
]
const KEYS: Record<string, Tool> = { p: 'pen', e: 'eraser', h: 'hand' }

type Props = {
  pen: Pen
  setPen: (change: Partial<Pen>) => void
  undo: () => void
  redo: () => void
  canUndo: boolean
  canRedo: boolean
}

export function Toolbar({ pen, setPen, undo, redo, canUndo, canRedo }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || document.querySelector('dialog[open]')) return
      const key = e.key.toLowerCase()
      if (e.ctrlKey || e.metaKey) {
        if (key !== 'z' && key !== 'y') return
        e.preventDefault()
        if (key === 'y' || e.shiftKey) redo()
        else undo()
      } else if (!e.altKey && KEYS[key]) setPen({ tool: KEYS[key] })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undo, redo, setPen])

  const custom = !COLORS.some(([, c]) => c === pen.color)
  const ring = 'outline-2 outline-offset-2 outline-ink'

  return (
    <div
      role="toolbar"
      aria-label="Drawing tools"
      aria-orientation="vertical"
      className="flex w-13 shrink-0 flex-col items-center gap-1 overflow-y-auto border-l border-line bg-panel py-2"
    >
      {TOOLS.map(([tool, label, Icon]) => (
        <IconButton key={tool} label={label} active={pen.tool === tool} onClick={() => setPen({ tool })}>
          <Icon size={19} />
        </IconButton>
      ))}
      <hr className="my-1 w-7 border-line" />
      {COLORS.map(([name, color]) => (
        <IconButton key={color} label={`${name} pen`} onClick={() => setPen({ color, tool: 'pen' })}>
          <span
            className={`paper size-5 rounded-full ${pen.color === color ? ring : ''}`}
            style={{ background: color }}
          />
        </IconButton>
      ))}
      <label
        title="Pick any color"
        className="relative grid size-9 shrink-0 cursor-pointer place-items-center rounded-md focus-within:outline-2 focus-within:outline-ink hover:bg-line/60"
      >
        {custom ? (
          <span className={`paper size-5 rounded-full ${ring}`} style={{ background: pen.color }} />
        ) : (
          <Palette size={19} />
        )}
        <input
          type="color"
          aria-label="Pick any color"
          value={pen.color}
          onChange={(e) => setPen({ color: e.target.value, tool: 'pen' })}
          className="absolute inset-0 size-full cursor-pointer opacity-0"
        />
      </label>
      <hr className="my-1 w-7 border-line" />
      {SIZES.map(([name, size]) => (
        <IconButton
          key={size}
          label={`${name} pen`}
          active={pen.size === size}
          onClick={() => setPen({ size, tool: 'pen' })}
        >
          <span className="w-5 rounded-full bg-current" style={{ height: size + 0.5 }} />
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
