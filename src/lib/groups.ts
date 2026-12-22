/** Groups are kept in one flat list. `parent` nests them, and the list order is the order on screen. */
import type { FileLink, Group, Library } from './store'

export const childrenOf = (groups: Group[], parent?: string) => groups.filter((g) => g.parent === parent)

/** The group itself and everything inside it. */
export function withInner(groups: Group[], id: string): Group[] {
  const group = groups.find((g) => g.id === id)
  return group ? [group, ...childrenOf(groups, id).flatMap((g) => withInner(groups, g.id))] : []
}

export const mapGroup = (groups: Group[], id: string, edit: (group: Group) => Group) =>
  groups.map((g) => (g.id === id ? edit(g) : g))

/** Puts one item right before or after another. */
export function moveNextTo<T>(list: T[], item: T, target: T, after: boolean): T[] {
  if (item === target || !list.includes(item) || !list.includes(target)) return list
  const rest = list.filter((x) => x !== item)
  rest.splice(rest.indexOf(target) + (after ? 1 : 0), 0, item)
  return rest
}

export function moveGroup(groups: Group[], id: string, targetId: string, after: boolean): Group[] {
  const group = groups.find((g) => g.id === id)
  const target = groups.find((g) => g.id === targetId)
  return group && target && group.parent === target.parent ? moveNextTo(groups, group, target, after) : groups
}

/** The starred files that still exist, in the user's order. */
export function favoriteFiles({ groups, favorites }: Library): FileLink[] {
  const files = new Map(groups.flatMap((g) => g.files).map((f) => [f.id, f]))
  return favorites.flatMap((id) => files.get(id) ?? [])
}

/** How a linked folder's `ignored` list names a subfolder, so it cannot be mistaken for a file. */
export const folderKey = (name: string) => `${name}/`

const ignore = (group: Group, name: string): Group =>
  group.folder ? { ...group, folder: { ...group.folder, ignored: [...group.folder.ignored, name] } } : group

/** A file removed by hand must not come back with the next look into the linked folder. */
export function removeFile(library: Library, id: string): Library {
  return {
    ...library,
    favorites: library.favorites.filter((f) => f !== id),
    groups: library.groups.map((group) => {
      const file = group.files.find((f) => f.id === id)
      if (!file) return group
      const rest = { ...group, files: group.files.filter((f) => f !== file) }
      return file.fromFolder ? ignore(rest, file.name) : rest
    }),
  }
}

/** Removes a group with everything inside it. One that came from a subfolder stays away, like a file does. */
export function removeGroup(library: Library, id: string): Library {
  const removed = withInner(library.groups, id)
  if (!removed.length) return library
  const [group] = removed
  const ids = new Set(removed.map((g) => g.id))
  const files = new Set(removed.flatMap((g) => g.files.map((f) => f.id)))
  let groups = library.groups.filter((g) => !ids.has(g.id))
  if (group.fromFolder && group.parent) {
    groups = mapGroup(groups, group.parent, (g) => ignore(g, folderKey(group.folder!.name)))
  }
  return { ...library, groups, favorites: library.favorites.filter((f) => !files.has(f)) }
}

/** Cuts the tie to a folder. The files and inner groups it brought stay as ordinary ones. */
export function unlinkFolder(groups: Group[], id: string): Group[] {
  const cut = new Set([id])
  const visit = (parent: string) => {
    for (const child of childrenOf(groups, parent)) {
      if (!child.fromFolder) continue
      cut.add(child.id)
      visit(child.id)
    }
  }
  visit(id)
  return groups.map((g) => {
    if (!cut.has(g.id)) return g
    const { folder: _, fromFolder: __, ...rest } = g
    return { ...rest, files: g.files.map(({ fromFolder: _, ...file }) => file) }
  })
}
