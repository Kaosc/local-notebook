import type { DocxDocument, DocxScrollViewer } from '@silurus/ooxml/docx'
import type { PptxPresentation, PptxScrollViewer } from '@silurus/ooxml/pptx'
import type { XlsxViewer, XlsxWorkbook } from '@silurus/ooxml/xlsx'
import { MoveHorizontal, Scan } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { officeKind } from '../lib/files'
import { getPlace, setPlace } from '../lib/store'
import { useSaved } from '../lib/use-saved'
import { Header } from './Header'
import { CannotOpen, OpenFile, type DocumentProps } from './OpenFile'
import { PageNumber } from './PageNumber'

type Loaded =
  | { kind: 'word'; source: DocxDocument; place: string }
  | { kind: 'powerpoint'; source: PptxPresentation; place: string }
  | { kind: 'excel'; source: XlsxWorkbook; place: string }
type Viewer =
  | Omit<DocxScrollViewer, 'load'>
  | Omit<PptxScrollViewer, 'load'>
  | Omit<XlsxViewer, 'load'>

/** Drawing helpers for things only some files have. All of this is fetched when the first Office file is opened. */
async function extras() {
  const [{ math }, { chartEx }, { threeD }, { regionMap }, { tiff }] = await Promise.all([
    import('@silurus/ooxml/math'),
    import('@silurus/ooxml/chart-ex'),
    import('@silurus/ooxml/three-d'),
    import('@silurus/ooxml/region-map'),
    import('@silurus/ooxml/tiff'),
  ])
  return { math, chartEx, threeD, regionMap, tiff }
}

async function open(name: string, bytes: ArrayBuffer, place: string): Promise<Loaded> {
  const kind = officeKind(name)!
  if (kind === 'word') {
    const [{ DocxDocument }, { legacyDoc }, more] = await Promise.all([
      import('@silurus/ooxml/docx'),
      import('@silurus/ooxml-legacy-office/doc'),
      extras(),
    ])
    return { kind, place, source: await DocxDocument.load(bytes, { ...more, legacyDoc }) }
  }
  if (kind === 'powerpoint') {
    const [{ PptxPresentation }, { legacyPpt }, more] = await Promise.all([
      import('@silurus/ooxml/pptx'),
      import('@silurus/ooxml-legacy-office/ppt'),
      extras(),
    ])
    return { kind, place, source: await PptxPresentation.load(bytes, { ...more, legacyPpt }) }
  }
  const [{ XlsxWorkbook }, { legacyXls }, more] = await Promise.all([
    import('@silurus/ooxml/xlsx'),
    import('@silurus/ooxml-legacy-office/xls'),
    extras(),
  ])
  return { kind, place, source: await XlsxWorkbook.load(bytes, { ...more, legacyXls }) }
}

const PASSWORD = 'It has a password. Remove the password in Office to see it here.'
const TOO_OLD =
  'This older Office format is only partly supported, and this file has something that cannot be shown. Save it as .docx, .xlsx or .pptx in Office to see it here.'

/** What to tell the user, by the reason the library gives. Other problems get the usual text. */
const REASONS: Record<string, string> = {
  encrypted: PASSWORD,
  'unsupported-encryption': PASSWORD,
  'unsupported-content': TOO_OLD,
  'legacy-binary-format': TOO_OLD,
}

async function load(id: string, file: File): Promise<Loaded> {
  const [bytes, place] = await Promise.all([file.arrayBuffer(), getPlace(id)])
  try {
    return await open(file.name, bytes, place ?? '')
  } catch (error) {
    const reason = REASONS[(error as { code?: string }).code ?? '']
    throw reason ? new CannotOpen(reason, { cause: error }) : error
  }
}
const close = (loaded: Loaded) => loaded.source.destroy()

/** Shows Word, Excel and PowerPoint files, for reading only. */
export function OfficeDocument(props: DocumentProps) {
  return (
    <OpenFile {...props} load={load} close={close}>
      {(loaded) => <OfficeViewer {...props} loaded={loaded} />}
    </OpenFile>
  )
}

/** Shares its zoom with the PDFs, except for sheets, which have no page to fit. */
type ZoomChoice = 'width' | 'page' | number
const clampZoom = (zoom: number) => Math.min(4, Math.max(0.2, zoom))

function OfficeViewer({ file, dark, toggleDark, paperDark, togglePaper, loaded }: DocumentProps & { loaded: Loaded }) {
  const isSheet = loaded.kind === 'excel'
  const holder = useRef<HTMLDivElement>(null)
  const viewer = useRef<Viewer | null>(null)
  const [choice, setChoice] = useSaved<ZoomChoice>(isSheet ? 'sheet-zoom' : 'pdf-zoom', isSheet ? 1 : 'width')
  const [zoom, setZoom] = useState(1)
  const [pages, setPages] = useState({ page: 0, count: 0 })
  const [failed, setFailed] = useState(false)
  const opensWith = useRef(choice)
  opensWith.current = choice

  const apply = (next: ZoomChoice) => {
    const shown = viewer.current
    if (!shown) return
    if (next === 'width') shown.fitWidth()
    else if (next === 'page') shown.fitPage()
    else shown.setScale(clampZoom(next))
    setChoice(typeof next === 'number' ? clampZoom(next) : next)
  }

  useEffect(() => {
    let current = true
    let shown: Viewer | undefined
    let wheeled = false
    const area = holder.current!
    // Ctrl and the wheel zoom inside the viewer. Other changes come from fitting, which is not a new choice.
    const onWheel = (e: WheelEvent) => void (wheeled = e.ctrlKey || e.metaKey)
    area.addEventListener('wheel', onWheel, { capture: true, passive: true })

    const shared = {
      zoomMin: 0.2,
      zoomMax: 4,
      onScaleChange: (scale: number) => {
        if (!current) return
        setZoom(scale)
        if (wheeled) setChoice(scale)
      },
      onError: (error: Error) => {
        console.error(error)
        if (current && !viewer.current) setFailed(true)
      },
    }
    const onPage = (page: number, count: number) => {
      if (current) setPages({ page, count })
    }
    // The page or sheet, and the distance into it at a zoom of 1.
    let timer = 0
    const savePlace = (...place: number[]) => {
      if (!viewer.current) return // still opening
      clearTimeout(timer)
      timer = window.setTimeout(() => setPlace(file.id, place.join(' ')).catch(console.error), 200)
    }
    const onScroll = (e: Event) => {
      const top = (e.target as HTMLElement).getBoundingClientRect().top
      const sheets = [...area.querySelectorAll<HTMLElement>('[data-ooxml-selection-surface]')]
      const page = sheets.find((s) => s.getBoundingClientRect().bottom > top)
      if (!page || !shown) return
      const at = Number(page.dataset.pageIndex ?? page.dataset.slideIndex)
      savePlace(at, (top - page.getBoundingClientRect().top) / shown.getScale())
    }
    if (loaded.kind !== 'excel') area.addEventListener('scroll', onScroll, { capture: true, passive: true })
    const paged = { ...shared, enableTextSelection: true, gap: 16, pageShadow: false as const }

    const show = async () => {
      const [at = 0, down = 0, right = 0] = loaded.place.split(' ').map((n) => Number(n) || 0)
      const start = opensWith.current
      if (loaded.kind === 'excel') {
        const { XlsxViewer } = await import('@silurus/ooxml/xlsx')
        if (!current) return
        const saveSheet = () => {
          if (!viewer.current) return // still opening
          const { x, y } = sheets.getViewportOffset()
          savePlace(sheets.sheetIndex, y / sheets.getScale(), x / sheets.getScale())
        }
        const sheets = XlsxViewer.fromWorkbook(area, loaded.source, {
          ...shared,
          showZoomSlider: false,
          selectionColor: '#5e5e5e',
          onSheetChange: saveSheet,
          onViewportChange: saveSheet,
        })
        shown = sheets
        await sheets.goToSheet(Math.min(at, sheets.sheetCount - 1))
      } else if (loaded.kind === 'word') {
        const { DocxScrollViewer } = await import('@silurus/ooxml/docx')
        if (!current) return
        shown = DocxScrollViewer.fromDocument(area, loaded.source, { ...paged, onVisiblePageChange: onPage })
        setPages({ page: 0, count: shown.pageCount })
      } else {
        const { PptxScrollViewer } = await import('@silurus/ooxml/pptx')
        if (!current) return
        shown = PptxScrollViewer.fromPresentation(area, loaded.source, { ...paged, onVisibleSlideChange: onPage })
        setPages({ page: 0, count: shown.slideCount })
      }
      if (!current) return
      if (start === 'width') shown.fitWidth()
      else if (start === 'page') shown.fitPage()
      else shown.setScale(start)
      if ('scrollToPage' in shown) shown.scrollToPage(at)
      else if ('scrollToSlide' in shown) shown.scrollToSlide(at)
      if ('setViewportOffset' in shown) {
        await shown.setViewportOffset({ x: right * shown.getScale(), y: down * shown.getScale() })
      } else {
        const scroller = [...area.querySelectorAll('div')].find((el) => getComputedStyle(el).overflowY === 'auto')
        scroller?.scrollBy(0, down * shown.getScale())
      }
      if (!current) return
      setZoom(shown.getScale())
      viewer.current = shown
    }
    show().catch((error) => {
      console.error(error)
      if (current) setFailed(true)
    })

    return () => {
      current = false
      viewer.current = null
      area.removeEventListener('wheel', onWheel, { capture: true })
      area.removeEventListener('scroll', onScroll, { capture: true })
      shown?.destroy()
      area.replaceChildren()
    }
  }, [loaded, file.id, setChoice])

  const goTo = (page: number) => {
    const shown = viewer.current
    if (!shown) return
    if ('scrollToPage' in shown) shown.scrollToPage(page)
    else if ('scrollToSlide' in shown) shown.scrollToSlide(page)
  }

  return (
    <section className={`flex min-w-0 flex-1 flex-col gap-1.5 ${paperDark ? 'dark-paper' : ''}`}>
      <Header
        title={file.name}
        pages={!isSheet && pages.count > 0 && <PageNumber page={pages.page + 1} count={pages.count} goTo={(n) => goTo(n - 1)} />}
        zoom={{
          value: zoom,
          set: apply,
          fits: isSheet
            ? []
            : [
                { label: 'Fit width', icon: <MoveHorizontal size={19} />, run: () => apply('width') },
                { label: 'Fit page', icon: <Scan size={19} />, run: () => apply('page') },
              ],
        }}
        paper={{ dark: paperDark, toggle: togglePaper }}
        dark={dark}
        toggleDark={toggleDark}
      />
      <div className="sheet relative min-h-0 flex-1 overflow-hidden bg-desk">
        {/* The viewer draws in light colors, so dark mode inverts it the way it does a PDF. */}
        <div ref={holder} data-office className="paper light absolute inset-0 text-text" />
        {failed && <p className="absolute inset-x-0 top-10 text-center text-sm text-muted">This file could not be shown.</p>}
      </div>
    </section>
  )
}
