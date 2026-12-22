import { useCallback, useEffect, useState, type ReactNode } from 'react'
import type { Pen } from './components/DrawLayer'
import { Header } from './components/Header'
import { PdfDocument } from './components/PdfDocument'
import { Sidebar, type Selection } from './components/Sidebar'
import { Button, Dialog } from './components/ui'
import { Whiteboard } from './components/Whiteboard'
import { canLinkFiles, pickPdfs } from './lib/files'
import { deleteBoard, deleteFileData, getHandle, setHandle, useLibrary, type FileLink, type Group } from './lib/store'

const GROUP_COLORS = ['#d2283c', '#e0a100', '#1c8a4b', '#2f7fd6', '#8a4fc7', '#0f9a9a', '#e07800', '#c2478d']

function useSaved<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    const saved = localStorage.getItem(key)
    return saved ? JSON.parse(saved) : initial
  })
  useEffect(() => localStorage.setItem(key, JSON.stringify(value)), [key, value])
  return [value, setValue] as const
}

const mapGroup = (groups: Group[], id: string, edit: (group: Group) => Group) =>
  groups.map((g) => (g.id === id ? edit(g) : g))

type Confirm = { title: string; text: string; action: string; run: () => void }

export function App() {
  const { library, change } = useLibrary()
  const [selected, setSelected] = useSaved<Selection | null>('selected', null)
  const [pen, setPenState] = useSaved<Pen>('pen', { tool: 'pen', color: '#2446b8', size: 3 })
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))
  const [confirm, setConfirm] = useState<Confirm | null>(null)

  const setPen = useCallback((next: Partial<Pen>) => setPenState((p) => ({ ...p, ...next })), [setPenState])
  const toggleDark = () => {
    document.documentElement.classList.toggle('dark', !dark)
    localStorage.setItem('theme', dark ? 'light' : 'dark')
    setDark(!dark)
  }

  if (!library) return null

  // Ask the browser not to clear our data when the disk runs low.
  const keepData = () => void navigator.storage?.persist?.()

  const addBoard = async () => {
    keepData()
    const id = crypto.randomUUID()
    await change((l) => {
      const used = new Set(l.boards.map((b) => b.name))
      let n = 1
      while (used.has(`Whiteboard ${n}`)) n++
      return { ...l, boards: [...l.boards, { id, name: `Whiteboard ${n}` }] }
    })
    setSelected({ type: 'board', id })
  }

  const addGroup = (name: string) => {
    keepData()
    change((l) => ({
      ...l,
      groups: [
        ...l.groups,
        { id: crypto.randomUUID(), name, color: GROUP_COLORS[l.groups.length % GROUP_COLORS.length], files: [] },
      ],
    }))
  }

  /** Links files to a group and opens the first. A file that is already there is opened, not added twice. */
  const linkFiles = async (groupId: string, handles: FileSystemFileHandle[]) => {
    const group = library.groups.find((g) => g.id === groupId)
    if (!group || handles.length === 0) return
    const known = await Promise.all(group.files.map(async (file) => ({ file, handle: await getHandle(file.id) })))
    const added: FileLink[] = []
    let first: string | undefined
    for (const handle of handles) {
      let id: string | undefined
      for (const k of known) if (k.handle && (await k.handle.isSameEntry(handle))) id = k.file.id
      if (!id) {
        id = crypto.randomUUID()
        added.push({ id, name: handle.name })
      }
      await setHandle(id, handle)
      first ??= id
    }
    await change((l) => ({ ...l, groups: mapGroup(l.groups, groupId, (g) => ({ ...g, files: [...g.files, ...added] })) }))
    setSelected({ type: 'file', id: first! })
  }

  const removeFile = async (id: string) => {
    await change((l) => ({ ...l, groups: l.groups.map((g) => ({ ...g, files: g.files.filter((f) => f.id !== id) })) }))
    await deleteFileData(id)
  }

  const reattach = async (id: string) => {
    const [handle] = await pickPdfs(false)
    if (!handle) return false
    await setHandle(id, handle)
    await change((l) => ({
      ...l,
      groups: l.groups.map((g) => ({
        ...g,
        files: g.files.map((f) => (f.id === id ? { ...f, name: handle.name } : f)),
      })),
    }))
    return true
  }

  const askRemoveFile = (id: string) =>
    setConfirm({
      title: 'Remove this PDF from the group?',
      text: 'The file stays on your PC. Drawings you have not saved to it are lost.',
      action: 'Remove',
      run: () => removeFile(id),
    })

  const group = selected?.type === 'file' && library.groups.find((g) => g.files.some((f) => f.id === selected.id))
  const file = group && group.files.find((f) => f.id === selected!.id)
  const board = selected?.type === 'board' && library.boards.find((b) => b.id === selected.id)
  const shared = { pen, setPen, dark, toggleDark }

  let content: ReactNode
  if (file) {
    content = (
      <PdfDocument
        key={file.id}
        file={file}
        {...shared}
        onReattach={() => reattach(file.id)}
        onRemove={() => askRemoveFile(file.id)}
        onCopySaved={(handle) => linkFiles(group.id, [handle])}
      />
    )
  } else if (board) {
    content = <Whiteboard key={board.id} board={board} {...shared} />
  } else {
    content = (
      <section className="flex min-w-0 flex-1 flex-col">
        <Header title="Local Notebook" dark={dark} toggleDark={toggleDark} />
        <div className="grid flex-1 place-items-center p-6">
          <div className="max-w-sm text-center">
            <h2 className="text-lg font-bold">
              {canLinkFiles ? 'Open something to draw on' : 'Use Chrome or Edge to open PDFs'}
            </h2>
            <p className="mt-1 text-muted">
              {canLinkFiles
                ? 'Create a group for a class, then press + next to its name to add PDFs. Or start a whiteboard.'
                : 'This browser cannot save to files on your PC. Whiteboards work here.'}
            </p>
          </div>
        </div>
      </section>
    )
  }

  return (
    <div className="flex h-full">
      <Sidebar
        library={library}
        selected={selected}
        select={setSelected}
        canLinkFiles={canLinkFiles}
        addBoard={addBoard}
        renameBoard={(id, name) =>
          change((l) => ({ ...l, boards: l.boards.map((b) => (b.id === id ? { ...b, name } : b)) }))
        }
        removeBoard={(id) =>
          setConfirm({
            title: 'Delete this whiteboard?',
            text: 'Its drawings are deleted for good.',
            action: 'Delete',
            run: async () => {
              await change((l) => ({ ...l, boards: l.boards.filter((b) => b.id !== id) }))
              await deleteBoard(id)
            },
          })
        }
        addGroup={addGroup}
        renameGroup={(id, name) => change((l) => ({ ...l, groups: mapGroup(l.groups, id, (g) => ({ ...g, name })) }))}
        removeGroup={(id) =>
          setConfirm({
            title: 'Remove this group?',
            text: 'Its PDFs stay on your PC. Drawings you have not saved to them are lost.',
            action: 'Remove',
            run: async () => {
              const files = library.groups.find((g) => g.id === id)?.files ?? []
              await change((l) => ({ ...l, groups: l.groups.filter((g) => g.id !== id) }))
              await Promise.all(files.map((f) => deleteFileData(f.id)))
            },
          })
        }
        addFiles={async (id) => linkFiles(id, await pickPdfs(true))}
        removeFile={askRemoveFile}
      />
      <main className="flex min-w-0 flex-1">{content}</main>
      {confirm && (
        <Dialog title={confirm.title} onClose={() => setConfirm(null)}>
          <p className="mb-5 text-muted">{confirm.text}</p>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setConfirm(null)}>Cancel</Button>
            <Button
              look="danger"
              onClick={() => {
                confirm.run()
                setConfirm(null)
              }}
            >
              {confirm.action}
            </Button>
          </div>
        </Dialog>
      )}
    </div>
  )
}
