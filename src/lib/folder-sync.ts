import { useCallback, useEffect, useRef, useState } from 'react'
import { canOpen } from './files'
import { childrenOf, folderKey } from './groups'
import {
  deleteFileData,
  getFolder,
  getHandle,
  hasDraft,
  readLibrary,
  setHandle,
  type ChangeLibrary,
  type FileLink,
  type FolderLink,
  type Group,
  type Library,
} from './store'

/** 'permission': the browser wants a click first. 'missing': the folder was moved or deleted. */
export type FolderState = 'ok' | 'permission' | 'missing'

/** One change to the file links at a time, across tabs too, so no file is added twice. */
export const withFilesLocked = <T>(work: () => Promise<T>): Promise<T> =>
  navigator.locks.request('local-notebook-files', work) as Promise<T>

/** What a folder holds. A subfolder is null when it cannot be read, and left out when there is nothing to open anywhere in it. */
type Tree = { files: FileSystemFileHandle[]; folders: Map<string, Tree | null> }

const EMPTY_TREE: Tree = { files: [], folders: new Map() }
const hasFiles = (tree: Tree) => tree.files.length > 0 || [...tree.folders.values()].some((t) => t !== null)
const byName = (a: FileSystemHandle, b: FileSystemHandle) =>
  a.name.localeCompare(b.name, undefined, { numeric: true })

async function scan(folder: FileSystemDirectoryHandle): Promise<Tree> {
  const files: FileSystemFileHandle[] = []
  const inner: FileSystemDirectoryHandle[] = []
  for await (const entry of folder.values()) {
    // Hidden files, code libraries with their thousands of readme files, and the notes Office leaves next to an open file.
    if (/^(\.|~\$)/.test(entry.name) || entry.name === 'node_modules') continue
    if (entry.kind === 'directory') inner.push(entry)
    else if (canOpen(entry.name)) files.push(entry)
  }
  inner.sort(byName)
  const trees = await Promise.all(inner.map((f) => scan(f).catch(() => null)))
  const folders = new Map(inner.map((f, i) => [f.name, trees[i]] as const).filter(([, t]) => !t || hasFiles(t)))
  return { files: files.sort(byName), folders }
}

/** Everything one look into a folder changes, collected first and applied to the library in one go. */
type Plan = {
  addedFiles: Map<string, FileLink[]>
  foundFiles: Set<string>
  goneFiles: Set<string>
  addedGroups: Group[]
  /** Groups made by hand that turn out to have a subfolder of the same name. */
  joinedGroups: Map<string, string>
  /** Groups whose subfolder is gone, innermost first. */
  lostGroups: string[]
}

async function planGroup(plan: Plan, groups: Group[], group: Group, folder: FolderLink, tree: Tree, openId?: string) {
  const added: FileLink[] = []
  const found = new Set<string>()
  for (const handle of tree.files) {
    let known: string | undefined
    for (const file of group.files.filter((f) => f.name === handle.name)) {
      if (await (await getHandle(file.id))?.isSameEntry(handle)) known = file.id
    }
    if (known) found.add(known)
    else if (!folder.ignored.includes(handle.name)) {
      const id = crypto.randomUUID()
      await setHandle(id, handle)
      added.push({ id, name: handle.name, fromFolder: true })
    }
  }
  if (added.length) plan.addedFiles.set(group.id, added)
  for (const file of group.files) {
    if (found.has(file.id)) {
      if (!file.fromFolder) plan.foundFiles.add(file.id)
    } else if (file.fromFolder && file.id !== openId && !(await hasDraft(file.id))) {
      // Files taken out of the folder leave the group, except an open one or one with unsaved changes.
      plan.goneFiles.add(file.id)
    }
  }

  const inner = childrenOf(groups, group.id)
  const present = new Set<string>()
  for (const [name, subtree] of tree.folders) {
    let child =
      inner.find((g) => g.fromFolder && g.folder?.name === name) ?? inner.find((g) => !g.folder && g.name === name)
    if (child) present.add(child.id)
    if (!subtree || folder.ignored.includes(folderKey(name))) continue
    if (!child) {
      if (!hasFiles(subtree)) continue
      child = {
        id: crypto.randomUUID(),
        name,
        files: [],
        collapsed: true,
        parent: group.id,
        fromFolder: true,
        folder: { name, ignored: [] },
      }
      plan.addedGroups.push(child)
    } else if (!child.fromFolder) plan.joinedGroups.set(child.id, name)
    await planGroup(plan, groups, child, child.folder ?? { name, ignored: [] }, subtree, openId)
  }
  for (const child of inner) {
    if (!child.fromFolder || present.has(child.id)) continue
    await planGroup(plan, groups, child, child.folder!, EMPTY_TREE, openId)
    plan.lostGroups.push(child.id)
  }
}

function applyPlan(library: Library, plan: Plan): Library {
  let groups = [...library.groups, ...plan.addedGroups].map((group) => {
    const added = plan.addedFiles.get(group.id) ?? []
    const joined = plan.joinedGroups.get(group.id)
    return {
      ...group,
      ...(joined !== undefined && { fromFolder: true, folder: { name: joined, ignored: [] } }),
      files: [
        ...group.files
          .filter((f) => !plan.goneFiles.has(f.id))
          .map((f) => (plan.foundFiles.has(f.id) ? { ...f, fromFolder: true } : f)),
        ...added,
      ],
    }
  })
  // A group stays while it still holds something of the user's own.
  for (const id of plan.lostGroups) {
    if (!childrenOf(groups, id).length) groups = groups.filter((g) => g.id !== id || g.files.length > 0)
  }
  return { ...library, groups, favorites: library.favorites.filter((id) => !plan.goneFiles.has(id)) }
}

async function syncGroup(group: Group, openId: string | undefined, change: ChangeLibrary): Promise<FolderState> {
  const folder = await getFolder(group.id)
  if (!group.folder || !folder) return 'missing'
  let tree: Tree
  try {
    if ((await folder.queryPermission({ mode: 'read' })) !== 'granted') return 'permission'
    tree = await scan(folder)
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'NotFoundError')) console.error(error)
    return 'missing'
  }

  const plan: Plan = {
    addedFiles: new Map(),
    foundFiles: new Set(),
    goneFiles: new Set(),
    addedGroups: [],
    joinedGroups: new Map(),
    lostGroups: [],
  }
  await planGroup(plan, (await readLibrary()).groups, group, group.folder, tree, openId)
  if (Object.values(plan).some((part) => (Array.isArray(part) ? part.length : part.size) > 0)) {
    await change((library) => applyPlan(library, plan))
    await Promise.all([...plan.goneFiles].map(deleteFileData))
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
          if (group.folder && !group.fromFolder) next[group.id] = await syncGroup(group, open.current, change)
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
