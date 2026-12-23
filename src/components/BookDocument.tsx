import { ChevronLeft, ChevronRight, List } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { getPlace, setPlace } from '../lib/store'
import { useSaved } from '../lib/use-saved'
import type { Book, Place, TocItem, View } from '../vendor/foliate-js/view.js'
import { Header } from './Header'
import { CannotOpen, OpenFile, type DocumentProps } from './OpenFile'
import { Dialog, IconButton } from './ui'

const library = () => import('../vendor/foliate-js/view.js') // only fetched once a book is opened

/**
 * Takes frames inside a page out. The rules in vite.config.ts stop them from loading, but Chrome already
 * connects to the other server before it checks, which tells that server the book was opened.
 */
async function withoutFrames(page: string | Blob | Promise<string | Blob>, type: DOMParserSupportedType) {
  const text = await page
  if (typeof text !== 'string' || !/frame|object|embed/i.test(text)) return text
  const doc = new DOMParser().parseFromString(text, type)
  for (const tag of ['iframe', 'frame', 'object', 'embed']) {
    for (const element of [...doc.getElementsByTagNameNS('*', tag)]) element.remove()
  }
  return type === 'text/html' ? doc.documentElement.outerHTML : new XMLSerializer().serializeToString(doc)
}

/** Copy-protected books would open as gibberish. Both formats say so in plain sight. */
async function isProtected(file: File) {
  const start = new DataView(await file.slice(0, 82).arrayBuffer())
  if (start.byteLength === 82 && (await file.slice(60, 68).text()) === 'BOOKMOBI') {
    const first = start.getUint32(78)
    const encryption = new DataView(await file.slice(first + 12, first + 14).arrayBuffer())
    return encryption.byteLength === 2 && encryption.getUint16(0) !== 0
  }
  // A zip lists its file names at the end.
  return /META-INF\/(rights\.xml|license\.lcpl)/.test(await file.slice(-300_000).text())
}

async function load(_: string, file: File) {
  if (await isProtected(file)) throw new CannotOpen('This book is copy-protected, so only the app it was bought for can open it.')
  const book = await (await library()).makeBook(file)
  book.transformTarget?.addEventListener('data', (e) => {
    const { detail } = e as CustomEvent
    if (/html|svg/.test(detail.type)) detail.data = withoutFrames(detail.data, detail.type)
  })
  return book
}
const close = (book: Book) => book.destroy?.()

/** Shows EPUB, MOBI and AZW3 files. The text is laid out in pages that fit the window. */
export function BookDocument(props: DocumentProps) {
  return (
    <OpenFile {...props} load={load} close={close}>
      {(book) => <Reader {...props} book={book} />}
    </OpenFile>
  )
}

/** Text is made bigger with zoom, because many books fix their font sizes. Pictures keep fitting the page. */
const pageStyle = (dark: boolean, size: number) => `
  :root { color-scheme: only ${dark ? 'dark' : 'light'}; background: ${dark ? '#141414' : '#fff'}; color: ${dark ? '#dcdcdc' : '#1a1a1a'}; }
  pre { white-space: pre-wrap !important; }
  body { zoom: ${size}; background: transparent !important; }
  body :is(img, svg, video) { zoom: ${1 / size}; }
  ${
    dark
      ? `body, body *:not(svg *) { color: inherit !important; background-color: transparent !important; border-color: #555 !important; }
         body a:any-link, body a:any-link * { color: #9db4ff !important; }`
      : ''
  }
`

/** Fixed pages, as in picture books, have no text to restyle, so dark mode inverts them the way it does a PDF. */
const FIXED_DARK = 'foliate-view.fixed::part(filter) { filter: invert(0.92) hue-rotate(180deg); }'

const KEYS: Record<string, -1 | 1> = { ArrowLeft: -1, PageUp: -1, ArrowRight: 1, PageDown: 1, ' ': 1 }

function Reader({ file, book, dark, toggleDark, paperDark, togglePaper }: DocumentProps & { book: Book }) {
  const holder = useRef<HTMLDivElement>(null)
  const view = useRef<View | null>(null)
  const [place, setPlaceState] = useState<Place | null>(null)
  const [size, setSize] = useSaved('book-text-size', 1)
  const [failed, setFailed] = useState(false)
  const [contents, setContents] = useState(false)

  const style = pageStyle(paperDark, size)
  const styleRef = useRef(style)
  styleRef.current = style
  useEffect(() => view.current?.renderer?.setStyles?.(style), [style])

  const turn = (direction: -1 | 1) => void (direction < 0 ? view.current?.goLeft() : view.current?.goRight())

  useEffect(() => {
    let current = true
    let shown: View | undefined
    let turned = 0

    const onKey = (e: KeyboardEvent) => {
      const direction = KEYS[e.key]
      if (!direction || e.ctrlKey || e.metaKey || e.altKey) return
      if (document.querySelector('dialog[open]')) return
      if (e.key === ' ' && (e.target as Element).closest?.('button')) return
      e.preventDefault()
      turn(direction)
    }
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || Math.abs(e.deltaY) < 10 || e.timeStamp - turned < 300) return
      turned = e.timeStamp
      turn(e.deltaY < 0 ? -1 : 1)
    }

    const open = async () => {
      const at = (await getPlace(file.id)) ?? undefined
      const { View } = await library()
      if (!current) return
      shown = new View()
      shown.className = 'block size-full'
      shown.addEventListener('relocate', (e) => {
        const next = (e as CustomEvent<Place>).detail
        setPlaceState({ fraction: next.fraction, cfi: next.cfi, tocItem: next.tocItem })
        setPlace(file.id, next.cfi).catch(console.error)
      })
      // Pages live in frames of their own, so their keys and wheel do not reach the window.
      shown.addEventListener('load', (e) => {
        const { doc } = (e as CustomEvent<{ doc: Document }>).detail
        doc.addEventListener('keydown', onKey)
        doc.addEventListener('wheel', onWheel, { passive: true })
      })
      shown.addEventListener('external-link', (e) => {
        e.preventDefault()
        const { href_ } = (e as CustomEvent<{ href_: string }>).detail
        if (/^(https?|mailto):/i.test(href_)) window.open(href_, '_blank', 'noopener,noreferrer')
      })
      holder.current!.append(shown)
      await shown.open(book)
      if (!current) return
      shown.classList.toggle('fixed', shown.isFixedLayout)
      shown.renderer!.setStyles?.(styleRef.current)
      view.current = shown
      await shown.init({ lastLocation: at, showTextStart: !at })
    }
    open().catch((error) => {
      console.error(error)
      if (current) setFailed(true)
    })

    const area = holder.current!
    window.addEventListener('keydown', onKey)
    area.addEventListener('wheel', onWheel, { passive: true })
    return () => {
      current = false
      view.current = null
      window.removeEventListener('keydown', onKey)
      area.removeEventListener('wheel', onWheel)
      try {
        shown?.close()
      } catch {
        // It was closed before it showed its first page.
      }
      shown?.remove()
    }
  }, [book, file.id])

  const toc = book.toc ?? []
  return (
    <section className={`flex min-w-0 flex-1 flex-col gap-1.5 ${paperDark ? 'dark-paper' : ''}`}>
      {paperDark && <style>{FIXED_DARK}</style>}
      <Header
        title={file.name}
        note={place?.tocItem?.label}
        pages={
          <div className="flex items-center gap-2 text-sm text-muted">
            {toc.length > 0 && (
              <IconButton label="Contents" onClick={() => setContents(true)}>
                <List size={19} />
              </IconButton>
            )}
            <IconButton label="Previous page" onClick={() => turn(-1)}>
              <ChevronLeft size={18} />
            </IconButton>
            <span aria-label="Read so far" className="w-10 text-center tabular-nums">
              {Math.round((place?.fraction || 0) * 100)}%
            </span>
            <IconButton label="Next page" onClick={() => turn(1)}>
              <ChevronRight size={18} />
            </IconButton>
          </div>
        }
        zoom={{
          value: size,
          set: (next) => setSize(Math.min(3, Math.max(0.5, next))),
          labels: ['Smaller text', 'Larger text'],
          fits: [],
        }}
        paper={{ dark: paperDark, toggle: togglePaper }}
        dark={dark}
        toggleDark={toggleDark}
      />
      <div className={`sheet relative min-h-0 flex-1 overflow-hidden ${paperDark ? 'bg-[#141414]' : 'bg-white'}`}>
        <div ref={holder} data-book className="absolute inset-0" />
        {failed && <p className="absolute inset-x-0 top-10 text-center text-sm text-muted">This book could not be shown.</p>}
      </div>
      {contents && (
        <Dialog title="Contents" onClose={() => setContents(false)}>
          <div className="max-h-[60vh] overflow-y-auto">
            <TocList
              items={toc}
              open={(href) => {
                setContents(false)
                view.current?.goTo(href)
              }}
            />
          </div>
        </Dialog>
      )}
    </section>
  )
}

function TocList({ items, open }: { items: TocItem[]; open: (href: string) => void }) {
  return (
    <ul className="not-first:ml-4">
      {items.map((item, i) => (
        <li key={i}>
          <button
            type="button"
            disabled={!item.href}
            onClick={() => open(item.href!)}
            className="w-full rounded-md px-2 py-1.5 text-left text-sm enabled:hover:bg-line/50"
          >
            {item.label?.trim() || 'Untitled'}
          </button>
          {!!item.subitems?.length && <TocList items={item.subitems} open={open} />}
        </li>
      ))}
    </ul>
  )
}
