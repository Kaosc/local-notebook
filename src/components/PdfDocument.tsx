import { Copy, MoveHorizontal, Save, Scan } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { allow, pickCopyTarget, writeFile } from '../lib/files'
import { extractStrokes, transformStroke, writeStrokes, type PageStrokes } from '../lib/pdf-ink'
import { openPdf, type OpenPdf } from '../lib/pdfjs'
import { deleteDraft, getDraft, setDraft } from '../lib/store'
import type { Stroke } from '../lib/strokes'
import { useHistory } from '../lib/use-history'
import { useSaved } from '../lib/use-saved'
import type { Pen } from './DrawLayer'
import { Header } from './Header'
import { OpenFile, type DocumentProps } from './OpenFile'
import { PageNumber } from './PageNumber'
import { PdfPage } from './PdfPage'
import { Toolbar } from './Toolbar'
import { Button, Dialog } from './ui'

type Drawing = {
  pen: Pen
  setPen: (change: Partial<Pen>) => void
  onCopySaved: (handle: FileSystemFileHandle) => Promise<void>
}
type Props = DocumentProps & Drawing

type Loaded = {
  handle: FileSystemFileHandle
  pdf: OpenPdf
  strokes: PageStrokes
  hasDraft: boolean
  lastModified: number
}

async function load(id: string, file: File, handle: FileSystemFileHandle): Promise<Loaded> {
  const own = await extractStrokes(new Uint8Array(await file.arrayBuffer()))
  const pdf = await openPdf(own.bytes)
  const strokes: PageStrokes = {}
  for (const [page, list] of Object.entries(own.strokes)) {
    strokes[+page] = list.map((s) => transformStroke(s, pdf.pages[+page].matrix))
  }
  const draft = await getDraft(id)
  if (draft && draft.lastModified !== file.lastModified) {
    // The file changed elsewhere since the draft was made, so keep the drawings from both.
    for (const [page, list] of Object.entries(draft.strokes)) {
      const ids = new Set(list.map((s) => s.id))
      draft.strokes[+page] = [...(strokes[+page] ?? []).filter((s) => !ids.has(s.id)), ...list]
    }
    draft.strokes = { ...strokes, ...draft.strokes }
  }
  return { handle, pdf, strokes: draft?.strokes ?? strokes, hasDraft: !!draft, lastModified: file.lastModified }
}
const close = (loaded: Loaded) => loaded.pdf.close()

export function PdfDocument(props: Props) {
  return (
    <OpenFile {...props} load={load} close={close}>
      {(loaded) => <PdfEditor {...props} loaded={loaded} />}
    </OpenFile>
  )
}

const CSS_PIXELS_PER_POINT = 96 / 72
const PADDING = 24
/** The zoom last chosen, which the next PDF opens with. */
type ZoomChoice = 'width' | 'page' | number
const clampZoom = (zoom: number) => Math.min(5, Math.max(0.2, zoom))

function PdfEditor({ file, pen, setPen, dark, toggleDark, paperDark, togglePaper, onCopySaved, loaded }: Props & { loaded: Loaded }) {
  const { pages } = loaded.pdf
  const history = useHistory<PageStrokes>(loaded.strokes)
  const { value: strokes, commit } = history
  const [saved, setSaved] = useState<PageStrokes | null>(loaded.hasDraft ? null : loaded.strokes)
  const [zoom, setZoomState] = useState(1)
  const [zoomChoice, setZoomChoice] = useSaved<ZoomChoice>('pdf-zoom', 'width')
  const [page, setPage] = useState(0)
  const [saving, setSaving] = useState<'closed' | 'open' | 'busy'>('closed')
  const [error, setError] = useState('')
  const scroller = useRef<HTMLDivElement>(null)
  const lastModified = useRef(loaded.lastModified)
  const dirty = strokes !== saved

  // Unsaved drawings survive closing the tab or switching files.
  useEffect(() => {
    if (dirty) setDraft(file.id, { strokes, lastModified: lastModified.current }).catch(console.error)
    else deleteDraft(file.id).catch(console.error)
  }, [strokes, dirty, file.id])

  const onAdd = useCallback(
    (index: number, stroke: Stroke) => commit((s) => ({ ...s, [index]: [...(s[index] ?? []), stroke] })),
    [commit],
  )
  const onErase = useCallback(
    (index: number, ids: Set<string>) => commit((s) => ({ ...s, [index]: s[index].filter((x) => !ids.has(x.id)) })),
    [commit],
  )
  const onPan = useCallback((dx: number, dy: number) => scroller.current?.scrollBy(-dx, -dy), [])

  // Zooming keeps the point under the cursor (or the middle of the view) in place.
  const anchor = useRef<{ x: number; y: number; ratio: number } | null>(null)
  const zoomRef = useRef(zoom)
  const fitsWidth = useRef(true)
  const setZoom = useCallback((next: number, at?: { x: number; y: number }, choice?: ZoomChoice) => {
    const el = scroller.current!
    const value = clampZoom(next)
    fitsWidth.current = choice === 'width'
    setZoomChoice(choice ?? value)
    anchor.current = {
      x: at?.x ?? el.clientWidth / 2,
      y: at?.y ?? el.clientHeight / 2,
      ratio: (anchor.current?.ratio ?? 1) * (value / zoomRef.current),
    }
    zoomRef.current = value
    setZoomState(value)
  }, [setZoomChoice])
  useLayoutEffect(() => {
    const el = scroller.current!
    const a = anchor.current
    if (!a) {
      // Just opened: a page wider than the view starts in the middle.
      el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2
      return
    }
    el.scrollLeft = (el.scrollLeft + a.x) * a.ratio - a.x
    el.scrollTop = (el.scrollTop + a.y) * a.ratio - a.y
    anchor.current = null
  }, [zoom])

  // Where the last jump landed. Near the end the page cannot reach the top, so remember which one was asked for.
  const landed = useRef<number | null>(null)
  const goToPage = useCallback((index: number) => {
    const el = scroller.current
    const target = el?.querySelector<HTMLElement>(`[data-page="${index}"]`)
    if (!el || !target) return
    el.scrollTop = target.offsetTop - PADDING
    landed.current = el.scrollTop
    setPage(index)
  }, [])

  const fitWidth = useCallback(() => {
    const widest = Math.max(...pages.map((p) => p.width))
    setZoom((scroller.current!.clientWidth - PADDING * 2) / (widest * CSS_PIXELS_PER_POINT), undefined, 'width')
  }, [pages, setZoom])
  const fitPage = useCallback((index: number) => {
    const el = scroller.current!
    const { width, height } = pages[index]
    const fit = Math.min((el.clientWidth - PADDING * 2) / width, (el.clientHeight - PADDING * 2) / height)
    setZoom(fit / CSS_PIXELS_PER_POINT, undefined, 'page')
  }, [pages, setZoom])

  const opensWith = useRef(zoomChoice)
  useLayoutEffect(() => {
    if (opensWith.current === 'width') fitWidth()
    else if (opensWith.current === 'page') fitPage(0)
    else setZoom(opensWith.current)
    anchor.current = null
    scroller.current!.scrollTop = 0
  }, [fitWidth, fitPage, setZoom])

  const showWholePage = () => {
    fitPage(page)
    requestAnimationFrame(() => goToPage(page))
  }

  // A page fitted to the width stays fitted when the window or sidebar is resized.
  useEffect(() => {
    const observer = new ResizeObserver(() => scroller.current && fitsWidth.current && fitWidth())
    observer.observe(scroller.current!)
    return () => observer.disconnect()
  }, [fitWidth])

  useEffect(() => {
    const el = scroller.current!
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      const box = el.getBoundingClientRect()
      setZoom(zoomRef.current * Math.exp(-e.deltaY * 0.002), { x: e.clientX - box.left, y: e.clientY - box.top })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [setZoom])

  const trackPage = () => {
    const el = scroller.current!
    if (landed.current !== null && Math.abs(el.scrollTop - landed.current) < 1) return
    landed.current = null
    const middle = el.scrollTop + el.clientHeight / 2
    const all = [...el.querySelectorAll<HTMLElement>('[data-page]')]
    const at = all.findIndex((p) => p.offsetTop + p.offsetHeight >= middle)
    setPage(at === -1 ? all.length - 1 : at)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 's') return
      e.preventDefault()
      setSaving((s) => (s === 'closed' ? 'open' : s))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  /** Reads the file again first, so changes made to it in another app are kept. */
  const buildPdf = async () => {
    const current = new Uint8Array(await (await loaded.handle.getFile()).arrayBuffer())
    return writeStrokes(current, strokes, pages.map((p) => p.matrix))
  }

  const save = async (work: () => Promise<boolean>) => {
    setSaving('busy')
    setError('')
    try {
      setSaving((await work()) ? 'closed' : 'open')
    } catch (e) {
      console.error(e)
      const missing = e instanceof DOMException && e.name === 'NotFoundError'
      const locked = e instanceof DOMException && e.name === 'NoModificationAllowedError'
      setError(
        missing
          ? 'The original file is no longer there. Open it again from the sidebar to reattach it. Your drawings are kept.'
          : locked
            ? 'Another program is using this file. Close it there and save again.'
            : e instanceof Error
              ? e.message
              : 'The file could not be saved.',
      )
      setSaving('open')
    }
  }

  const saveOriginal = async () => {
    if (!(await allow(loaded.handle, 'readwrite'))) {
      setError('The browser needs your permission to change this file.')
      return false
    }
    await writeFile(loaded.handle, await buildPdf())
    lastModified.current = (await loaded.handle.getFile()).lastModified
    setSaved(strokes)
    return true
  }

  const saveCopy = async () => {
    const target = await pickCopyTarget(loaded.handle, file.name.replace(/\.pdf$/i, '') + ' (notes).pdf')
    if (!target) return false
    if (await target.isSameEntry(loaded.handle)) return saveOriginal()
    await writeFile(target, await buildPdf())
    // The drawings now live in the copy. The original stays as it was.
    setSaved(strokes)
    await deleteDraft(file.id)
    await onCopySaved(target)
    return true
  }

  return (
    <section className={`flex min-w-0 flex-1 flex-col gap-1.5 ${paperDark ? 'dark-paper' : ''}`}>
      <Header
        title={file.name}
        note={dirty && 'Unsaved drawings'}
        pages={<PageNumber page={page + 1} count={pages.length} goTo={(n) => goToPage(n - 1)} />}
        paper={{ dark: paperDark, toggle: togglePaper }}
        dark={dark}
        toggleDark={toggleDark}
        zoom={{
          value: zoom,
          set: setZoom,
          fits: [
            { label: 'Fit width', icon: <MoveHorizontal size={19} />, run: fitWidth },
            { label: 'Fit page', icon: <Scan size={19} />, run: showWholePage },
          ],
        }}
      >
        <Button look="main" className="ml-2" onClick={() => setSaving('open')}>
          <Save size={17} /> Save
        </Button>
      </Header>
      <div className="flex min-h-0 flex-1 gap-1.5">
        <div ref={scroller} data-scroller onScroll={trackPage} className="sheet relative min-w-0 flex-1 overflow-auto bg-desk [scrollbar-gutter:stable]">
          <div className="flex w-max min-w-full flex-col gap-4 p-6">
            {pages.map((info, i) => (
              <PdfPage
                key={i}
                info={info}
                index={i}
                scale={zoom * CSS_PIXELS_PER_POINT}
                strokes={strokes[i] ?? NO_STROKES}
                pen={pen}
                onAdd={onAdd}
                onErase={onErase}
                onPan={onPan}
              />
            ))}
          </div>
        </div>
        <Toolbar pen={pen} setPen={setPen} {...history} />
      </div>
      {saving !== 'closed' && (
        <Dialog title="Save drawings" onClose={() => saving !== 'busy' && (setSaving('closed'), setError(''))}>
          <div className="grid gap-2">
            <Button look="main" disabled={saving === 'busy'} onClick={() => save(saveOriginal)}>
              <Save size={17} /> Save to original
            </Button>
            <Button disabled={saving === 'busy'} onClick={() => save(saveCopy)}>
              <Copy size={17} /> Save a copy
            </Button>
          </div>
          <p role={error ? 'alert' : undefined} className={`mt-3 text-sm ${error ? 'text-danger' : 'text-muted'}`}>
            {error || 'A copy is added to the same group and leaves the original unchanged.'}
          </p>
        </Dialog>
      )}
    </section>
  )
}

const NO_STROKES: Stroke[] = []
