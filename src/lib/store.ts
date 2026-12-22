/** Everything the app remembers lives in this browser's IndexedDB. PDFs stay where they are on disk. */
import { del, get, set, update } from 'idb-keyval'
import { useCallback, useEffect, useState } from 'react'
import type { PageStrokes } from './pdf-ink'
import type { Stroke } from './strokes'

/** `fromFolder` marks a PDF that comes and goes with the group's linked folder. */
export type FileLink = { id: string; name: string; fromFolder?: boolean }
/** `ignored` holds names of PDFs the user removed from the group but not from the folder. */
export type FolderLink = { name: string; ignored: string[] }
export type Group = { id: string; name: string; color: string; files: FileLink[]; collapsed?: boolean; folder?: FolderLink }
export type Board = { id: string; name: string }
export type Library = { groups: Group[]; boards: Board[] }
export type ChangeLibrary = (edit: (library: Library) => Library) => Promise<void>

/** Drawings not yet written to the PDF, with the file's timestamp when they were made. */
export type Draft = { strokes: PageStrokes; lastModified: number }

const EMPTY: Library = { groups: [], boards: [] }
export const readLibrary = async () => (await get<Library>('library')) ?? EMPTY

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
    await update<Library>('library', (saved) => edit(saved ?? EMPTY))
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

export const deleteFileData = (id: string) => Promise.all([del(`handle:${id}`), del(`draft:${id}`)])

export const getBoard = async (id: string) => (await get<Stroke[]>(`board:${id}`)) ?? []
export const setBoard = (id: string, strokes: Stroke[]) => set(`board:${id}`, strokes)
export const deleteBoard = (id: string) => del(`board:${id}`)
