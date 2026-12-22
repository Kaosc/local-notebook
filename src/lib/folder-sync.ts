import { useCallback, useEffect, useRef, useState } from 'react'
import {
  deleteFileData,
  getDraft,
  getFolder,
  getHandle,
  readLibrary,
  setHandle,
  type ChangeLibrary,
  type FileLink,
  type Group,
} from './store'

/** 'permission': the browser wants a click first. 'missing': the folder was moved or deleted. */
export type FolderState = 'ok' | 'permission' | 'missing'

/** One change to the file links at a time, across tabs too, so no PDF is added twice. */
export const withFilesLocked = <T>(work: () => Promise<T>): Promise<T> =>
  navigator.locks.request('local-notebook-files', work) as Promise<T>

async function listPdfs(folder: FileSystemDirectoryHandle) {
  const pdfs: FileSystemFileHandle[] = []
  for await (const entry of folder.values()) {
    if (entry.kind === 'file' && /^[^.].*\.pdf$/i.test(entry.name)) pdfs.push(entry)
  }
  return pdfs.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
}

async function syncGroup(group: Group, openId: string | undefined, change: ChangeLibrary): Promise<FolderState> {
  const folder = await getFolder(group.id)
  if (!group.folder || !folder) return 'missing'
  let pdfs: FileSystemFileHandle[]
  try {
    if ((await folder.queryPermission({ mode: 'read' })) !== 'granted') return 'permission'
    pdfs = await listPdfs(folder)
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'NotFoundError')) console.error(error)
    return 'missing'
  }

  const found = new Set<string>()
  const added: FileLink[] = []
  for (const pdf of pdfs) {
    let known: string | undefined
    for (const file of group.files.filter((f) => f.name === pdf.name)) {
      if (await (await getHandle(file.id))?.isSameEntry(pdf)) known = file.id
    }
    if (known) found.add(known)
    else if (!group.folder.ignored.includes(pdf.name)) {
      const id = crypto.randomUUID()
      await setHandle(id, pdf)
      added.push({ id, name: pdf.name, fromFolder: true })
    }
  }

  // PDFs taken out of the folder leave the group, except an open one or one with unsaved drawings.
  const gone = new Set<string>()
  for (const file of group.files) {
    if (file.fromFolder && !found.has(file.id) && file.id !== openId && !(await getDraft(file.id))) gone.add(file.id)
  }

  const joined = group.files.some((f) => found.has(f.id) && !f.fromFolder)
  if (added.length || gone.size || joined) {
    await change((library) => ({
      ...library,
      groups: library.groups.map((g) =>
        g.id !== group.id
          ? g
          : {
              ...g,
              files: [
                ...g.files.filter((f) => !gone.has(f.id)).map((f) => (found.has(f.id) ? { ...f, fromFolder: true } : f)),
                ...added,
              ],
            },
      ),
    }))
    await Promise.all([...gone].map(deleteFileData))
  }
  return 'ok'
}

/** Keeps groups in step with their linked folders: on start, and each time the user comes back to the app. */
export function useFolderSync(ready: boolean, openId: string | undefined, change: ChangeLibrary) {
  const [states, setStates] = useState<Record<string, FolderState>>({})
  const open = useRef(openId)
  open.current = openId

  const sync = useCallback(
    () =>
      withFilesLocked(async () => {
        const next: Record<string, FolderState> = {}
        for (const group of (await readLibrary()).groups) {
          if (group.folder) next[group.id] = await syncGroup(group, open.current, change)
        }
        setStates(next)
      }).catch(console.error),
    [change],
  )

  useEffect(() => {
    if (!ready) return
    sync()
    window.addEventListener('focus', sync)
    return () => window.removeEventListener('focus', sync)
  }, [ready, sync])

  /** Must run from a click, or the browser refuses to ask. */
  const allowFolder = async (groupId: string) => {
    await (await getFolder(groupId))?.requestPermission({ mode: 'read' })
    await sync()
  }

  return { states, sync, allowFolder }
}
