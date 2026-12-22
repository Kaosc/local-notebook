/** Everything the app remembers lives in this browser's IndexedDB. Files stay where they are on disk. */
import { del, get, set, update } from 'idb-keyval'
import { useCallback, useEffect, useState } from 'react'
import type { PageStrokes } from './pdf-ink'
import type { Stroke } from './strokes'

/**
 * `fromFolder` marks a file that comes and goes with the group's linked folder.
 * `dark` is how the user wants to see this file. Until they choose, it follows the app.
 */
export type FileLink = { id: string; name: string; fromFolder?: boolean; dark?: boolean }
/** `ignored` holds names of files and subfolders the user removed from the group but not from the folder. */
export type FolderLink = { name: string; ignored: string[] }
export type Group = {
  id: string
  name: string
  files: FileLink[]
  collapsed?: boolean
  folder?: FolderLink
  /** The group this one is inside of. */
  parent?: string
  /** Marks a group that stands for a subfolder of its parent's linked folder. */
  fromFolder?: boolean
}
export type Board = { id: string; name: string }
/** `favorites` holds the ids of starred files in the user's order. */
export type Library = { groups: Group[]; boards: Board[]; favorites: string[] }
export type ChangeLibrary = (edit: (library: Library) => Library) => Promise<void>

/** Drawings not yet written to the PDF, with the file's timestamp when they were made. */
export type Draft = { strokes: PageStrokes; lastModified: number }

/** Fills in what a library saved by an older version does not have yet. */
const complete = (saved?: Partial<Library>): Library => ({ groups: [], boards: [], favorites: [], ...saved })
export const readLibrary = async () => complete(await get<Library>('library'))

const channel = new BroadcastChannel('local-notebook')

export function useLibrary() {
  const [library, setLibrary] = useState<Library | null>(null)

  useEffect(() => {
    const load = () => readLibrary().then(setLibrary)
    load()
    // Keep other open tabs in step.
    channel.addEventListener('message', load)
    return () => channel.removeEventListener('message', load)
  }, [])

  const change = useCallback<ChangeLibrary>(async (edit) => {
    await update<Library>('library', (saved) => edit(complete(saved)))
    setLibrary(await readLibrary())
    channel.postMessage('changed')
  }, [])

  return { library, change }
}

export const getHandle = (id: string) => get<FileSystemFileHandle>(`handle:${id}`)
export const setHandle = (id: string, handle: FileSystemFileHandle) => set(`handle:${id}`, handle)

export const getFolder = (groupId: string) => get<FileSystemDirectoryHandle>(`folder:${groupId}`)
export const setFolder = (groupId: string, handle: FileSystemDirectoryHandle) => set(`folder:${groupId}`, handle)
export const deleteFolder = (groupId: string) => del(`folder:${groupId}`)

export const getDraft = (id: string) => get<Draft>(`draft:${id}`)
export const setDraft = (id: string, draft: Draft) => set(`draft:${id}`, draft)
export const deleteDraft = (id: string) => del(`draft:${id}`)

/** Where the user stopped reading a book, as an EPUB CFI. */
export const getPlace = (id: string) => get<string>(`place:${id}`)
export const setPlace = (id: string, place: string) => set(`place:${id}`, place)

export const deleteFileData = (id: string) =>
  Promise.all([del(`handle:${id}`), del(`draft:${id}`), del(`place:${id}`)])

export const getBoard = async (id: string) => (await get<Stroke[]>(`board:${id}`)) ?? []
export const setBoard = (id: string, strokes: Stroke[]) => set(`board:${id}`, strokes)
export const deleteBoard = (id: string) => del(`board:${id}`)
