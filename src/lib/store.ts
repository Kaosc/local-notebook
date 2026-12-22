/** Everything the app remembers lives in this browser's IndexedDB. PDFs stay where they are on disk. */
import { del, get, set, update } from 'idb-keyval'
import { useCallback, useEffect, useState } from 'react'
import type { PageStrokes } from './pdf-ink'
import type { Stroke } from './strokes'

export type FileLink = { id: string; name: string }
export type Group = { id: string; name: string; color: string; files: FileLink[]; collapsed?: boolean }
export type Board = { id: string; name: string }
export type Library = { groups: Group[]; boards: Board[] }

/** Drawings not yet written to the PDF, with the file's timestamp when they were made. */
export type Draft = { strokes: PageStrokes; lastModified: number }

const EMPTY: Library = { groups: [], boards: [] }
const channel = new BroadcastChannel('local-notebook')

export function useLibrary() {
  const [library, setLibrary] = useState<Library | null>(null)

  useEffect(() => {
    const load = () => get<Library>('library').then((saved) => setLibrary(saved ?? EMPTY))
    load()
    // Keep other open tabs in step.
    channel.addEventListener('message', load)
    return () => channel.removeEventListener('message', load)
  }, [])

  const change = useCallback(async (edit: (library: Library) => Library) => {
    await update<Library>('library', (saved) => edit(saved ?? EMPTY))
    setLibrary((await get<Library>('library')) ?? EMPTY)
    channel.postMessage('changed')
  }, [])

  return { library, change }
}

export const getHandle = (id: string) => get<FileSystemFileHandle>(`handle:${id}`)
export const setHandle = (id: string, handle: FileSystemFileHandle) => set(`handle:${id}`, handle)

export const getDraft = (id: string) => get<Draft>(`draft:${id}`)
export const setDraft = (id: string, draft: Draft) => set(`draft:${id}`, draft)
export const deleteDraft = (id: string) => del(`draft:${id}`)

export const deleteFileData = (id: string) => Promise.all([del(`handle:${id}`), del(`draft:${id}`)])

export const getBoard = async (id: string) => (await get<Stroke[]>(`board:${id}`)) ?? []
export const setBoard = (id: string, strokes: Stroke[]) => set(`board:${id}`, strokes)
export const deleteBoard = (id: string) => del(`board:${id}`)
