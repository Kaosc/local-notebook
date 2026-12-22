import { describe, expect, it } from 'vitest'
import { favoriteFiles, moveGroup, removeFile, removeGroup, unlinkFolder } from '../src/lib/groups'
import type { Library } from '../src/lib/store'

/** Statistics is linked to a folder with a subfolder "week 1", which has a subfolder "lab". */
const library = (): Library => ({
  boards: [],
  favorites: ['lab-pdf', 'exam', 'intro'],
  groups: [
    { id: 'law', name: 'Law', files: [{ id: 'exam', name: 'exam.pdf' }] },
    {
      id: 'stats',
      name: 'Statistics',
      folder: { name: 'stats', ignored: [] },
      files: [{ id: 'intro', name: 'intro.pdf', fromFolder: true, dark: true }],
    },
    { id: 'week', name: 'Renamed', parent: 'stats', fromFolder: true, folder: { name: 'week 1', ignored: [] }, files: [] },
    {
      id: 'lab',
      name: 'lab',
      parent: 'week',
      fromFolder: true,
      folder: { name: 'lab', ignored: [] },
      files: [{ id: 'lab-pdf', name: 'lab.pdf', fromFolder: true }],
    },
    { id: 'mine', name: 'Mine', parent: 'stats', files: [] },
  ],
})
const ids = (l: { id: string }[]) => l.map((x) => x.id)

describe('groups', () => {
  it('moves a group among its siblings only', () => {
    const { groups } = library()
    expect(ids(moveGroup(groups, 'stats', 'law', false)).slice(0, 2)).toEqual(['stats', 'law'])
    expect(ids(moveGroup(groups, 'week', 'mine', true)).slice(-2)).toEqual(['mine', 'week'])
    expect(moveGroup(groups, 'mine', 'law', false)).toBe(groups)
    expect(moveGroup(groups, 'law', 'law', true)).toBe(groups)
  })

  it('removes a group with everything inside it and keeps its subfolder away', () => {
    const next = removeGroup(library(), 'week')
    expect(ids(next.groups)).toEqual(['law', 'stats', 'mine'])
    expect(next.groups[1].folder!.ignored).toEqual(['week 1/'])
    expect(next.favorites).toEqual(['exam', 'intro'])
  })

  it('removes a PDF from its group and the favorites, and remembers a synced one', () => {
    const next = removeFile(removeFile(library(), 'intro'), 'exam')
    expect(next.groups[0].files).toEqual([])
    expect(next.groups[1].folder!.ignored).toEqual(['intro.pdf'])
    expect(next.favorites).toEqual(['lab-pdf'])
  })

  it('lists favorites in their own order and skips missing files', () => {
    const l = library()
    expect(ids(favoriteFiles({ ...l, favorites: ['lab-pdf', 'nope', 'exam'] }))).toEqual(['lab-pdf', 'exam'])
  })

  it('unlinks a folder all the way down and keeps the PDFs', () => {
    const groups = unlinkFolder(library().groups, 'stats')
    expect(groups.some((g) => g.folder || g.fromFolder || g.files.some((f) => f.fromFolder))).toBe(false)
    expect(groups[1].files).toEqual([{ id: 'intro', name: 'intro.pdf', dark: true }])
    expect(groups[3].parent).toBe('week')
  })
})
