import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { BookDocument } from './components/BookDocument'
import type { Pen } from './components/DrawLayer'
import { GroupDialog, type GroupEdit } from './components/GroupDialog'
import { Header, OpenSidebar } from './components/Header'
import { PdfDocument } from './components/PdfDocument'
import { Home } from './components/Home'
import { MarkdownDocument } from './components/MarkdownDocument'
import { NewGroupDialog } from './components/NewGroupDialog'
import { OfficeDocument } from './components/OfficeDocument'
import { ResizeHandle } from './components/ResizeHandle'
import { Sidebar, type Selection } from './components/Sidebar'
import { Button, Dialog } from './components/ui'
import { Whiteboard } from './components/Whiteboard'
import { canLinkFiles, isBook, isBrave, isMarkdown, officeKind, pickFiles, titleOf } from './lib/files'
import { useFolderSync, withFilesLocked } from './lib/folder-sync'
import { mapGroup, moveGroup, moveNextTo, removeFile, removeGroup, unlinkFolder, withInner } from './lib/groups'
import {
  deleteBoard,
  deleteFileData,
  deleteFolder,
  getHandle,
  getPlace,
  readLibrary,
  setFolder,
  setHandle,
  setPlace,
  useLibrary,
  type FileLink,
  type Group,
} from './lib/store'
import { useSaved } from './lib/use-saved'
import { useSpaceHeld } from './lib/use-space-held'

const DEFAULT_PEN: Pen = { tool: 'pen', color: '#2446b8', highlight: '#ffe100', size: 3 }
const SIDEBAR = { min: 190, max: 480, initial: 256 }

const HELP_TITLE = isBrave ? 'Turn on file access in Brave' : 'Open this site in Chrome or Edge to add files'
const HELP_TEXT = isBrave
  ? 'Go to brave://flags/#file-system-access-api, choose Enabled and relaunch Brave. Then press + again.'
  : 'This browser does not let websites open and save files on your PC. Whiteboards work here, but groups and whiteboards you make here do not move to the other browser.'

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
  const [newGroup, setNewGroup] = useState<{ parent?: string } | null>(null)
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

  /** Adds an empty group and gives its id. */
  const addGroup = async (name: string, parent?: string) => {
    keepData()
    const id = crypto.randomUUID()
    await change((l) => ({
      ...l,
      groups: [
        ...(parent ? mapGroup(l.groups, parent, (g) => ({ ...g, collapsed: false })) : l.groups),
        { id, name, parent, files: [] },
      ],
    }))
    return id
  }

  /**
   * Links files to a group and opens the first. A file that is already there is opened, not added twice.
   * A copy of `original` opens at the same place and with the same light or dark setting.
   */
  const linkFiles = async (groupId: string, handles: FileSystemFileHandle[], original?: FileLink) => {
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
          added.push({ id, name: handle.name, dark: original?.dark })
          const place = original && (await getPlace(original.id))
          if (place) await setPlace(id, place)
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

  const saveGroup = async (id: string, { name, folder }: GroupEdit) => {
    if (folder === undefined) return change((l) => ({ ...l, groups: mapGroup(l.groups, id, (g) => ({ ...g, name })) }))
    await withFilesLocked(async () => {
      if (folder) await setFolder(id, folder)
      else await deleteFolder(id)
      await change((l) => ({
        ...l,
        groups: mapGroup(unlinkFolder(l.groups, id), id, (g) => ({
          ...g,
          name,
          ...(folder && { folder: { name: folder.name, ignored: [] } }),
        })),
      }))
    })
    await sync()
  }

  const addFiles = async (id: string) =>
    canLinkFiles ? linkFiles(id, await pickFiles(true)) : setBrowserHelp(true)

  const groupFromFiles = async (files: FileSystemFileHandle[], parent?: string) =>
    linkFiles(await addGroup(titleOf(files[0].name), parent), files)

  const groupFromFolder = async (folder: FileSystemDirectoryHandle, parent?: string) =>
    saveGroup(await addGroup(folder.name, parent), { name: folder.name, folder })

  const editFile = (id: string, edit: Partial<FileLink>) =>
    change((l) => ({
      ...l,
      groups: l.groups.map((g) => ({ ...g, files: g.files.map((f) => (f.id === id ? { ...f, ...edit } : f)) })),
    }))

  const reattach = async (id: string) => {
    const [handle] = await pickFiles(false)
    if (!handle) return false
    await setHandle(id, handle)
    await editFile(id, { name: handle.name })
    return true
  }

  const askRemoveGroup = ({ id }: Group) => {
    const nested = library.groups.some((g) => g.parent === id)
    setConfirm({
      title: nested ? 'Remove this group and the groups inside it?' : 'Remove this group?',
      text: `${nested ? 'The' : 'Its'} files stay on your PC. Drawings you have not saved to them are lost.`,
      action: 'Remove',
      run: () =>
        withFilesLocked(async () => {
          const removed = withInner((await readLibrary()).groups, id)
          await change((l) => removeGroup(l, id))
          await Promise.all(removed.flatMap((g) => [deleteFolder(g.id), ...g.files.map((f) => deleteFileData(f.id))]))
        }),
    })
  }

  const askRemoveFile = (id: string) =>
    setConfirm({
      title: 'Remove this file from the group?',
      text: 'The file stays on your PC. Changes you have not saved to it are lost.',
      action: 'Remove',
      run: async () => {
        await change((l) => removeFile(l, id))
        await deleteFileData(id)
      },
    })

  const group = selected?.type === 'file' && library.groups.find((g) => g.files.some((f) => f.id === selected.id))
  const file = group && group.files.find((f) => f.id === selected!.id)
  const board = selected?.type === 'board' && library.boards.find((b) => b.id === selected.id)
  const edited = library.groups.find((g) => g.id === editedGroup)
  const shared = { pen: activePen, setPen, dark, toggleDark }

  let content: ReactNode
  if (file) {
    const props = {
      file,
      dark,
      toggleDark,
      paperDark: file.dark ?? dark,
      togglePaper: () => editFile(file.id, { dark: !(file.dark ?? dark) }),
      onReattach: () => reattach(file.id),
      onRemove: () => askRemoveFile(file.id),
    }
    const onCopySaved = (handle: FileSystemFileHandle) => linkFiles(group.id, [handle], file)
    content = isBook(file.name) ? (
      <BookDocument key={file.id} {...props} />
    ) : officeKind(file.name) ? (
      <OfficeDocument key={file.id} {...props} />
    ) : isMarkdown(file.name) ? (
      <MarkdownDocument key={file.id} {...props} onCopySaved={onCopySaved} />
    ) : (
      <PdfDocument
        key={file.id}
        {...props}
        pen={activePen}
        setPen={setPen}
        onCopySaved={onCopySaved}
      />
    )
  } else if (board) {
    content = <Whiteboard key={board.id} board={board} {...shared} />
  } else {
    content = (
      <section className={`flex min-w-0 flex-1 flex-col gap-1.5 ${dark ? 'dark-paper' : ''}`}>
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
    <div className="flex h-full p-1.5">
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
            newGroup={(parent) => (canLinkFiles ? setNewGroup({ parent }) : setBrowserHelp(true))}
            toggleGroup={(id) =>
              change((l) => ({ ...l, groups: mapGroup(l.groups, id, (g) => ({ ...g, collapsed: !g.collapsed })) }))
            }
            moveGroup={(id, target, after) => change((l) => ({ ...l, groups: moveGroup(l.groups, id, target, after) }))}
            moveFavorite={(id, target, after) =>
              change((l) => ({ ...l, favorites: moveNextTo(l.favorites, id, target, after) }))
            }
            toggleFavorite={(id) =>
              change((l) => ({
                ...l,
                favorites: l.favorites.includes(id) ? l.favorites.filter((f) => f !== id) : [...l.favorites, id],
              }))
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
      {newGroup && (
        <NewGroupDialog
          onClose={() => setNewGroup(null)}
          onFiles={(files) => {
            setNewGroup(null)
            groupFromFiles(files, newGroup.parent)
          }}
          onFolder={(folder) => {
            setNewGroup(null)
            groupFromFolder(folder, newGroup.parent)
          }}
        />
      )}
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
