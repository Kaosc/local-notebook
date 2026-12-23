import { BookOpen, Pencil } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { deleteDraft, getPlace, getTextDraft, setDraft, setPlace } from '../lib/store'
import { decodeText } from '../lib/text'
import { useSaved } from '../lib/use-saved'
import { Header } from './Header'
import { OpenFile, type DocumentProps } from './OpenFile'
import { SaveButton } from './SaveButton'
import { Button } from './ui'

type Loaded = {
  handle: FileSystemFileHandle
  /** What the file on disk holds, with plain line ends. */
  original: string
  text: string
  /** Of the file the text was started from. */
  lastModified: number
  windowsLines: boolean
  /** How far down the reader was, from 0 to 1. */
  place: number
  MarkdownText: typeof import('./MarkdownText').MarkdownText
}

async function load(id: string, file: File, handle: FileSystemFileHandle): Promise<Loaded> {
  const [{ MarkdownText }, bytes, draft, place] = await Promise.all([
    import('./MarkdownText'), // only fetched once a Markdown file is opened
    file.arrayBuffer(),
    getTextDraft(id),
    getPlace(id),
  ])
  const raw = decodeText(new Uint8Array(bytes))
  const original = raw.replace(/\r\n?/g, '\n')
  return {
    handle,
    original,
    text: draft?.text ?? original,
    lastModified: draft?.lastModified ?? file.lastModified,
    windowsLines: raw.includes('\r\n'),
    place: Number(place) || 0,
    MarkdownText,
  }
}
const close = () => {}

type Props = DocumentProps & { onCopySaved: (handle: FileSystemFileHandle) => Promise<void> }

/** Shows a Markdown file as a page, or as text to edit. */
export function MarkdownDocument(props: Props) {
  return (
    <OpenFile {...props} load={load} close={close}>
      {(loaded) => <Editor {...props} loaded={loaded} />}
    </OpenFile>
  )
}

function Editor({ file, dark, toggleDark, paperDark, togglePaper, onCopySaved, loaded }: Props & { loaded: Loaded }) {
  const { MarkdownText } = loaded
  const [text, setText] = useState(loaded.text)
  const [saved, setSaved] = useState(loaded.original)
  const [editing, setEditing] = useState(false)
  const [size, setSize] = useSaved('book-text-size', 1)
  const lastModified = useRef(loaded.lastModified)
  const area = useRef<HTMLElement>(null)
  const place = useRef(loaded.place)
  const dirty = text !== saved

  // Unsaved text survives closing the tab or switching files.
  useEffect(() => {
    if (dirty) setDraft(file.id, { text, lastModified: lastModified.current }).catch(console.error)
    else deleteDraft(file.id).catch(console.error)
  }, [text, dirty, file.id])

  // Switching between reading and editing, or reopening the file, keeps about the same place.
  useLayoutEffect(() => {
    const el = area.current!
    el.scrollTop = place.current * (el.scrollHeight - el.clientHeight)
    el.focus({ preventScroll: true })
  }, [editing])
  const timer = useRef(0)
  const trackPlace = () => {
    const el = area.current!
    place.current = el.scrollTop / Math.max(1, el.scrollHeight - el.clientHeight)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setPlace(file.id, String(place.current)).catch(console.error), 200)
  }

  const build = async (original: boolean) => {
    if (original && (await loaded.handle.getFile()).lastModified !== lastModified.current) {
      throw new Error('Another program changed this file after you opened it. Save a copy to keep both versions.')
    }
    return new TextEncoder().encode(loaded.windowsLines ? text.replace(/\n/g, '\r\n') : text)
  }

  const page = useMemo(() => !editing && <MarkdownText text={text} />, [MarkdownText, editing, text])
  const column = { fontSize: `${size}rem` }

  return (
    <section className="flex min-w-0 flex-1 flex-col gap-1.5">
      <Header
        title={file.name}
        note={dirty && 'Unsaved changes'}
        zoom={{
          value: size,
          set: (next) => setSize(Math.min(3, Math.max(0.5, next))),
          labels: ['Smaller text', 'Larger text'],
          fits: [],
        }}
        paper={{ dark: paperDark, toggle: togglePaper }}
        dark={dark}
        toggleDark={toggleDark}
      >
        <Button className="ml-2 w-24" onClick={() => setEditing(!editing)}>
          {editing ? <BookOpen size={17} /> : <Pencil size={17} />} {editing ? 'Read' : 'Edit'}
        </Button>
        <SaveButton
          title="Save changes"
          handle={loaded.handle}
          copyName={file.name.replace(/(\.\w+)$/, ' (copy)$1')}
          build={build}
          onSaved={(at) => {
            lastModified.current = at
            setSaved(text)
          }}
          onCopySaved={async (copy) => {
            // The changes now live in the copy. The original stays as it was.
            setSaved(text)
            await deleteDraft(file.id)
            await onCopySaved(copy)
          }}
        />
      </Header>
      <div className={`sheet min-h-0 flex-1 overflow-hidden text-text ${paperDark ? 'dark bg-[#141414]' : 'light bg-white'}`}>
        {editing ? (
          <textarea
            ref={(el) => void (area.current = el)}
            aria-label={`Text of ${file.name}`}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onScroll={trackPlace}
            spellCheck={false}
            style={column}
            className="block size-full resize-none bg-transparent px-[max(2rem,calc(50%-24em))] py-8 font-mono leading-relaxed outline-none"
          />
        ) : (
          <div ref={(el) => void (area.current = el)} tabIndex={-1} onScroll={trackPlace} className="size-full overflow-y-auto outline-none">
            <div style={column} className="mx-auto max-w-[48em] px-8 py-8">
              {page}
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
