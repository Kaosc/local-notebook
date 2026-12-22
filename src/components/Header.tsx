import { Contrast, Moon, PanelLeftOpen, Sun, ZoomIn, ZoomOut } from 'lucide-react'
import { createContext, useContext, type ReactNode } from 'react'
import { IconButton } from './ui'

/** Set while the sidebar is hidden, so every page's header can bring it back. */
export const OpenSidebar = createContext<(() => void) | null>(null)

type Props = {
  title: string
  note?: ReactNode
  /** Shown left of the zoom buttons. */
  pages?: ReactNode
  zoom?: { value: number; set: (zoom: number) => void; labels?: [smaller: string, larger: string]; fits: { label: string; icon: ReactNode; run: () => void }[] }
  /** For a document, which can be light or dark on its own. */
  paper?: { dark: boolean; toggle: () => void }
  dark: boolean
  toggleDark: () => void
  children?: ReactNode
}

export function Header({ title, note, pages, zoom, paper, dark, toggleDark, children }: Props) {
  const openSidebar = useContext(OpenSidebar)
  return (
    <header className="flex h-14 shrink-0 sheet items-center gap-1 bg-toolbar px-4">
      {openSidebar && (
        <IconButton label="Show sidebar" className="mr-2 -ml-2" onClick={openSidebar}>
          <PanelLeftOpen size={19} />
        </IconButton>
      )}
      <div className="mr-auto min-w-0 pr-3">
        <h1 className="truncate text-[15px] leading-5 font-bold">{title}</h1>
        {note && <div className="truncate text-[13px] text-muted">{note}</div>}
      </div>
      {pages && <div className="mr-5 shrink-0">{pages}</div>}
      {zoom && (
        <>
          <IconButton label={zoom.labels?.[0] ?? 'Zoom out'} onClick={() => zoom.set(zoom.value / 1.2)}>
            <ZoomOut size={19} />
          </IconButton>
          <button
            type="button"
            title="Reset to 100%"
            onClick={() => zoom.set(1)}
            className="h-9 w-13 rounded-md text-sm tabular-nums hover:bg-line/60"
          >
            {Math.round(zoom.value * 100)}%
          </button>
          <IconButton label={zoom.labels?.[1] ?? 'Zoom in'} onClick={() => zoom.set(zoom.value * 1.2)}>
            <ZoomIn size={19} />
          </IconButton>
          {zoom.fits.map((fit) => (
            <IconButton key={fit.label} label={fit.label} onClick={fit.run}>
              {fit.icon}
            </IconButton>
          ))}
        </>
      )}
      {paper && (
        <IconButton label={paper.dark ? 'Show this document in light mode' : 'Show this document in dark mode'} onClick={paper.toggle}>
          <Contrast size={19} className={paper.dark ? 'rotate-180' : ''} />
        </IconButton>
      )}
      <IconButton label={dark ? 'Switch to light mode' : 'Switch to dark mode'} onClick={toggleDark}>
        {dark ? <Sun size={19} /> : <Moon size={19} />}
      </IconButton>
      {children}
    </header>
  )
}
