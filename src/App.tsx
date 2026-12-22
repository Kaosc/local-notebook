import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Pen } from './components/DrawLayer'
import { DEFAULT_GROUP_COLOR, GroupDialog, type GroupEdit } from './components/GroupDialog'
import { Header, OpenSidebar } from './components/Header'
import { PdfDocument } from './components/PdfDocument'
import { Home } from './components/Home'
import { ResizeHandle } from './components/ResizeHandle'
import { Sidebar, type Selection } from './components/Sidebar'
import { Button, Dialog } from './components/ui'
import { Whiteboard } from './components/Whiteboard'
import { canLinkFiles, isBrave, pickPdfs } from './lib/files'
import { useFolderSync, withFilesLocked } from './lib/folder-sync'
import {
  deleteBoard,
  deleteFileData,
  deleteFolder,
  getHandle,
  readLibrary,
  setFolder,
  setHandle,
  useLibrary,
  type FileLink,
  type Group,
} from './lib/store'
import { useSpaceHeld } from './lib/use-space-held'

const DEFAULT_PEN: Pen = { tool: 'pen', color: '#2446b8', highlight: '#ffe100', size: 3 }
const SIDEBAR = { min: 190, max: 480, initial: 256 }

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

const HELP_TITLE = isBrave ? 'Turn on file access in Brave' : 'Open this site in Chrome or Edge to add PDFs'
const HELP_TEXT = isBrave
  ? 'Go to brave://flags/#file-system-access-api, choose Enabled and relaunch Brave. Then press + again.'
  : 'This browser does not let websites open and save files on your PC. Whiteboards work here, but groups and whiteboards you make here do not move to the other browser.'

/** A PDF removed by hand must not come back with the next look into the linked folder. */
function withoutFile(group: Group, id: string): Group {
  const file = group.files.find((f) => f.id === id)
  if (!file) return group
  const files = group.files.filter((f) => f !== file)
  if (!group.folder || !file.fromFolder) return { ...group, files }
  return { ...group, files, folder: { ...group.folder, ignored: [...group.folder.ignored, file.name] } }
}

type Confirm = { title: string; text: string; action: string; run: () => void }

export function App() {
  const { library, change } = useLibrary()
  const [selected, setSelected] = useSaved<Selection | null>('selected', null)
  const [sidebarHidden, setSidebarHidden] = useSaved('sidebar-hidden', false)
  const [savedPen, setPenState] = useSaved<Partial<Pen>>('pen', {})
  const [sidebarWidth, setSidebarWidth] = useSaved('sidebar-width', SIDEBAR.initial)
  const spaceHeld = useSpaceHeld()
  const activePen = useMemo<Pen>(() => ({ ...DEFAULT_PEN, ...savedPen, ...(spaceHeld && { tool: 'hand' }) }), [savedPen, spaceHeld])
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))
  const [confirm, setConfirm] = useState<Confirm | null>(null)
  const [editedGroup, setEditedGroup] = useState<string | null>(null)
  const [browserHelp, setBrowserHelp] = useState(false)

  const { states: folderStates, sync, allowFolder } = useFolderSync(
    library !== null,
    selected?.type === 'file' ? selected.id : undefined,
    change,
  )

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
        { id: crypto.randomUUID(), name, color: DEFAULT_GROUP_COLOR, files: [] },
      ],
    }))
  }

  /** Links files to a group and opens the first. A file that is already there is opened, not added twice. */
  const linkFiles = async (groupId: string, handles: FileSystemFileHandle[]) => {
    const first = await withFilesLocked(async () => {
      const group = (await readLibrary()).groups.find((g) => g.id === groupId)
      if (!group) return
      const known = await Promise.all(group.files.map(async (file) => ({ file, handle: await getHandle(file.id) })))
      const added: FileLink[] = []
      let first: string | undefined
      for (const handle of handles) {
        let id: string | undefined
        for (const k of known) if (await k.handle?.isSameEntry(handle)) id = k.file.id
        if (!id) {
          id = crypto.randomUUID()
          added.push({ id, name: handle.name })
        }
        await setHandle(id, handle)
        first ??= id
      }
      const names = new Set(added.map((f) => f.name))
      await change((l) => ({
        ...l,
        groups: mapGroup(l.groups, groupId, (g) => ({
          ...g,
          collapsed: false,
          files: [...g.files, ...added],
          folder: g.folder && { ...g.folder, ignored: g.folder.ignored.filter((name) => !names.has(name)) },
        })),
      }))
      return first
    })
    if (first) setSelected({ type: 'file', id: first })
  }

  const saveGroup = async (id: string, { name, color, folder }: GroupEdit) => {
    if (folder) await setFolder(id, folder)
    await change((l) => ({
      ...l,
      groups: mapGroup(l.groups, id, (g) => {
        const next = { ...g, name, color }
        if (folder === undefined) return next
        // PDFs from the old folder stay in the group as ordinary links.
        const files = g.files.map(({ id, name }) => ({ id, name }))
        return { ...next, files, folder: folder ? { name: folder.name, ignored: [] } : undefined }
      }),
    }))
    if (folder === null) await deleteFolder(id)
    if (folder !== undefined) await sync()
  }

  const addFiles = async (id: string) =>
    canLinkFiles ? linkFiles(id, await pickPdfs(true)) : setBrowserHelp(true)

  const removeFile = async (id: string) => {
    await change((l) => ({ ...l, groups: l.groups.map((g) => withoutFile(g, id)) }))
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

  const askRemoveGroup = (group: Group) =>
    setConfirm({
      title: 'Remove this group?',
      text: 'Its PDFs stay on your PC. Drawings you have not saved to them are lost.',
      action: 'Remove',
      run: async () => {
        await change((l) => ({ ...l, groups: l.groups.filter((g) => g.id !== group.id) }))
        await Promise.all([deleteFolder(group.id), ...group.files.map((f) => deleteFileData(f.id))])
      },
    })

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
  const edited = library.groups.find((g) => g.id === editedGroup)
  const shared = { pen: activePen, setPen, dark, toggleDark }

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
        <Header title="Home" dark={dark} toggleDark={toggleDark} />
        <Home
          library={library}
          select={setSelected}
          addBoard={addBoard}
          addFiles={addFiles}
          notice={
            !canLinkFiles && (
              <div className="rounded-lg border border-line bg-panel p-4">
                <h2 className="font-bold">{HELP_TITLE}</h2>
                <p className="mt-1 text-muted">{HELP_TEXT}</p>
              </div>
            )
          }
        />
      </section>
    )
  }

  return (
    <div className="flex h-full">
      {!sidebarHidden && (
        <>
          <Sidebar
            width={sidebarWidth}
            library={library}
            selected={selected}
            select={setSelected}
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
            toggleGroup={(id) =>
              change((l) => ({ ...l, groups: mapGroup(l.groups, id, (g) => ({ ...g, collapsed: !g.collapsed })) }))
            }
            editGroup={setEditedGroup}
            addFiles={addFiles}
            atHome={!file && !board}
            hide={() => setSidebarHidden(true)}
            removeFile={askRemoveFile}
            folderStates={folderStates}
            allowFolder={allowFolder}
          />
          <ResizeHandle width={sidebarWidth} {...SIDEBAR} onChange={setSidebarWidth} />
        </>
      )}
      <OpenSidebar value={sidebarHidden ? () => setSidebarHidden(false) : null}>
        <main className="flex min-w-0 flex-1">{content}</main>
      </OpenSidebar>
      {edited && (
        <GroupDialog
          group={edited}
          onClose={() => setEditedGroup(null)}
          onSave={(next) => {
            saveGroup(edited.id, next)
            setEditedGroup(null)
          }}
          onRemove={() => {
            setEditedGroup(null)
            askRemoveGroup(edited)
          }}
        />
      )}
      {browserHelp && (
        <Dialog title={HELP_TITLE} onClose={() => setBrowserHelp(false)}>
          <p className="mb-5 text-muted select-text">{HELP_TEXT}</p>
          <div className="flex justify-end">
            <Button look="main" onClick={() => setBrowserHelp(false)}>
              Got it
            </Button>
          </div>
        </Dialog>
      )}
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
