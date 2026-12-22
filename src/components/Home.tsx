import { Plus } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { titleOf } from '../lib/files'
import { childrenOf } from '../lib/groups'
import { getBoard, type Board, type Group, type Library } from '../lib/store'
import { boundsOf, type Stroke } from '../lib/strokes'
import { Marks } from './DrawLayer'
import type { Selection } from './Sidebar'
import { FileIcon, IconButton } from './ui'

type Props = {
  library: Library
  select: (selection: Selection) => void
  addBoard: () => void
  addFiles: (groupId: string) => void
  notice: ReactNode
}

export function Home({ library, select, addBoard, addFiles, notice }: Props) {
  return (
    <div className="sheet flex-1 overflow-y-auto bg-desk [scrollbar-gutter:stable]">
      <div className="flex min-h-full flex-col space-y-8 p-6">
        {notice}
        <section aria-labelledby="home-boards">
          <h2 id="home-boards" className="mb-3 text-lg font-bold">
            Whiteboards
          </h2>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-4">
            {library.boards.map((board) => (
              <li key={board.id}>
                <button
                  type="button"
                  onClick={() => select({ type: 'board', id: board.id })}
                  className="block w-full overflow-hidden rounded-lg border border-line bg-panel text-left hover:border-muted"
                >
                  <BoardPreview board={board} />
                  <span className="block truncate border-t border-line px-3 py-2 text-sm font-semibold">
                    {board.name}
                  </span>
                </button>
              </li>
            ))}
            <li>
              <button
                type="button"
                onClick={addBoard}
                className="flex size-full min-h-24 items-center justify-center gap-2 rounded-lg border border-dashed border-muted/60 text-sm font-semibold hover:bg-line/40"
              >
                <Plus size={17} /> New whiteboard
              </button>
            </li>
          </ul>
        </section>

        <section aria-labelledby="home-groups">
          <h2 id="home-groups" className="mb-3 text-lg font-bold">
            Groups
          </h2>
          {library.groups.length === 0 && (
            <p className="text-muted">Create a group in the sidebar, then add PDFs and books to it with +.</p>
          )}
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(30rem,100%),1fr))] gap-4">
            {childrenOf(library.groups).map((group) => (
              <div key={group.id} className="rounded-lg border border-line bg-panel p-3">
                <GroupSection group={group} groups={library.groups} select={select} addFiles={addFiles} />
              </div>
            ))}
          </div>
        </section>

        <footer className="mt-auto text-center text-xs text-muted">Made with love by Kaosc and Claude</footer>
      </div>
    </div>
  )
}

type GroupSectionProps = Pick<Props, 'select' | 'addFiles'> & { group: Group; groups: Group[] }

function GroupSection({ group, groups, select, addFiles }: GroupSectionProps) {
  const inner = childrenOf(groups, group.id)
  return (
    <section data-group aria-label={group.name}>
      <div className="flex items-center gap-2 rounded-md bg-title pl-3">
        <h3 className="mr-auto min-w-0 truncate font-bold">{group.name}</h3>
        <IconButton label={`Add files to ${group.name}`} onClick={() => addFiles(group.id)}>
          <Plus size={18} />
        </IconButton>
      </div>
      {inner.length > 0 && (
        <div className="mt-3 ml-4 space-y-3">
          {inner.map((g) => (
            <GroupSection key={g.id} group={g} groups={groups} select={select} addFiles={addFiles} />
          ))}
        </div>
      )}
      {group.files.length > 0 ? (
        <ul className="mt-2 grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-2">
          {group.files.map((file) => (
            <li key={file.id}>
              <button
                type="button"
                title={file.name}
                onClick={() => select({ type: 'file', id: file.id })}
                className="flex h-11 w-full items-center gap-2 rounded-md bg-line/40 px-3 text-left text-sm hover:bg-line/80"
              >
                <FileIcon name={file.name} className="shrink-0 text-muted" />
                <span className="truncate">{titleOf(file.name)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        inner.length === 0 && <p className="mt-2 pl-3 text-sm text-muted">No files yet</p>
      )}
    </section>
  )
}

function BoardPreview({ board }: { board: Board }) {
  const [strokes, setStrokes] = useState<Stroke[]>([])
  useEffect(() => {
    let current = true
    getBoard(board.id).then((s) => current && setStrokes(s))
    return () => {
      current = false
    }
  }, [board.id])

  const { left, top, right, bottom } = strokes.length ? boundsOf(strokes) : { left: 0, top: 0, right: 1, bottom: 1 }
  // Small drawings keep a natural size instead of filling the card.
  const width = Math.max(right - left + 40, 400)
  const height = Math.max(bottom - top + 40, 250)
  const viewBox = `${(left + right - width) / 2} ${(top + bottom - height) / 2} ${width} ${height}`

  return (
    <span className="relative block aspect-8/5" aria-hidden>
      <span className="paper absolute inset-0 bg-white" />
      <svg viewBox={viewBox} className="highlights absolute inset-0 size-full">
        <Marks strokes={strokes} highlighter />
      </svg>
      <svg viewBox={viewBox} className="paper absolute inset-0 size-full">
        <Marks strokes={strokes} />
      </svg>
    </span>
  )
}
