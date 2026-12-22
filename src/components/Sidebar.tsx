import { ChevronDown, FileText, FolderPlus, House, PanelLeftClose, Pencil, Plus, Presentation, Star, Trash2, X } from 'lucide-react'
import { useState, type HTMLAttributes, type ReactNode } from 'react'
import type { FolderState } from '../lib/folder-sync'
import { childrenOf, favoriteFiles, withInner } from '../lib/groups'
import type { Group, Library } from '../lib/store'
import { useReorder } from '../lib/use-reorder'
import { FolderNotice } from './FolderNotice'
import { IconButton } from './ui'

export type Selection = { type: 'board' | 'file'; id: string }

type Props = {
  width: number
  library: Library
  selected: Selection | null
  select: (selection: Selection | null) => void
  atHome: boolean
  hide: () => void
  addBoard: () => void
  renameBoard: (id: string, name: string) => void
  removeBoard: (id: string) => void
  addGroup: (name: string, parent?: string) => void
  moveGroup: (id: string, target: string, after: boolean) => void
  moveFavorite: (id: string, target: string, after: boolean) => void
  toggleFavorite: (id: string) => void
  toggleGroup: (id: string) => void
  editGroup: (id: string) => void
  addFiles: (groupId: string) => void
  removeFile: (id: string) => void
  folderStates: Record<string, FolderState>
  allowFolder: (groupId: string) => void
}

export function Sidebar(p: Props) {
  const [editing, setEditing] = useState<string | null>(null)
  const { groups } = p.library
  const favorites = favoriteFiles(p.library)
  const reorder = useReorder(({ list, id }, target, after) =>
    list === FAVORITES ? p.moveFavorite(id, target, after) : p.moveGroup(id, target, after),
  )

  const nameBox = (id: string, name: string, save: (name: string) => void) => (
    <NameInput
      key={id}
      initial={name}
      onDone={(value) => {
        setEditing(null)
        if (value && value !== name) save(value)
      }}
    />
  )

  const newGroupBox = (parent?: string) =>
    editing === NEW_GROUP + (parent ?? '') ? (
      <NameInput
        initial=""
        placeholder={parent ? 'Group name' : 'Class name'}
        onDone={(name) => {
          setEditing(null)
          if (name) p.addGroup(name, parent)
        }}
      />
    ) : null

  const groupList = (parent?: string) => {
    const siblings = childrenOf(groups, parent)
    const ids = siblings.map((g) => g.id)
    return siblings.map((group) => groupSection(group, `groups:${parent ?? ''}`, ids))
  }

  const groupSection = (group: Group, list: string, ids: string[]) => {
    const open = !group.collapsed
    const naming = editing === NEW_GROUP + group.id
    const hasInner = groups.some((g) => g.parent === group.id)
    return (
      <section key={group.id} data-group aria-label={group.name} className="relative pt-2" {...reorder.slot(list, group.id)}>
        <div className="group relative flex items-start rounded-md bg-title" {...reorder.grip(list, group.id, ids)}>
          <h2 className="min-w-0 flex-1 text-[15px] leading-tight font-bold">
            <button
              type="button"
              aria-expanded={open}
              title={group.name}
              onClick={() => p.toggleGroup(group.id)}
              className="flex min-h-9 w-full items-center gap-1.5 rounded-md px-1.5 py-1 text-left"
            >
              <ChevronDown
                size={16}
                className={`shrink-0 text-muted transition-transform motion-reduce:transition-none ${open ? '' : '-rotate-90'}`}
              />
              <span className="min-w-0 wrap-break-word">{group.name}</span>
              {!open && (
                <span className="ml-auto pl-1 text-sm font-normal text-muted tabular-nums">
                  {withInner(groups, group.id).reduce((sum, g) => sum + g.files.length, 0)}
                </span>
              )}
            </button>
          </h2>
          {/* Lies over the name, so the name gets the full width the rest of the time. */}
          <div className="absolute top-1 right-9 flex bg-title opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:static pointer-coarse:mt-1 pointer-coarse:opacity-100">
            <SmallButton label={`Edit ${group.name}`} onClick={() => p.editGroup(group.id)}>
              <Pencil size={14} />
            </SmallButton>
            <SmallButton
              label={`New group in ${group.name}`}
              onClick={() => {
                if (!open) p.toggleGroup(group.id)
                setEditing(NEW_GROUP + group.id)
              }}
            >
              <FolderPlus size={15} />
            </SmallButton>
          </div>
          <IconButton label={`Add PDFs to ${group.name}`} onClick={() => p.addFiles(group.id)}>
            <Plus size={18} />
          </IconButton>
        </div>
        {group.folder && !group.fromFolder && (
          <FolderNotice
            state={p.folderStates[group.id]}
            folder={group.folder.name}
            onAllow={() => p.allowFolder(group.id)}
            onEdit={() => p.editGroup(group.id)}
          />
        )}
        {open && (
          <>
            {(hasInner || naming) && (
              <div className="ml-3">
                {groupList(group.id)}
                {naming && <div className="pt-2">{newGroupBox(group.id)}</div>}
              </div>
            )}
            {group.files.length > 0 ? (
              <ul className="mt-1">
                {group.files.map((file) => {
                  const starred = p.library.favorites.includes(file.id)
                  return (
                    <Row
                      key={file.id}
                      icon={<FileText size={16} />}
                      name={withoutPdf(file.name)}
                      active={p.selected?.id === file.id}
                      onClick={() => p.select({ type: 'file', id: file.id })}
                    >
                      <SmallButton
                        label={`${starred ? 'Unstar' : 'Star'} ${file.name}`}
                        onClick={() => p.toggleFavorite(file.id)}
                      >
                        <Star size={15} className={starred ? 'fill-current' : ''} />
                      </SmallButton>
                      <SmallButton label={`Remove ${file.name} from group`} onClick={() => p.removeFile(file.id)}>
                        <X size={15} />
                      </SmallButton>
                    </Row>
                  )
                })}
              </ul>
            ) : (
              !hasInner &&
              !naming && (
                <p className="mt-1 pl-2 text-sm text-muted">
                  {group.folder ? 'No PDFs in the folder yet' : 'Press + to add PDFs'}
                </p>
              )
            )}
          </>
        )}
      </section>
    )
  }

  return (
    <nav
      aria-label="Library"
      style={{ width: p.width }}
      onDragOver={reorder.onDragOver}
      className="sheet flex shrink-0 flex-col overflow-hidden bg-sidebar"
    >
      <div className="border-b border-edge p-3">
        <div className="mb-2 flex items-center gap-1">
          <button
            type="button"
            aria-current={p.atHome || undefined}
            onClick={() => p.select(null)}
            className={`flex h-9 min-w-0 flex-1 items-center gap-2 rounded-md px-3 text-sm font-semibold ${p.atHome ? 'bg-line/80' : 'hover:bg-line/40'}`}
          >
            <House size={17} /> Home
          </button>
          <IconButton label="Hide sidebar" onClick={p.hide}>
            <PanelLeftClose size={19} />
          </IconButton>
        </div>
        <button
          type="button"
          onClick={p.addBoard}
          className="mb-1 flex h-9 w-full items-center gap-2 rounded-md bg-ink px-3 text-sm font-semibold text-on-ink hover:opacity-90"
        >
          <Plus size={17} /> New whiteboard
        </button>
        <ul className="max-h-48 overflow-y-auto">
          {p.library.boards.map((board) =>
            editing === board.id ? (
              <li key={board.id}>{nameBox(board.id, board.name, (name) => p.renameBoard(board.id, name))}</li>
            ) : (
              <Row
                key={board.id}
                icon={<Presentation size={16} />}
                name={board.name}
                active={p.selected?.id === board.id}
                onClick={() => p.select({ type: 'board', id: board.id })}
              >
                <SmallButton label={`Rename ${board.name}`} onClick={() => setEditing(board.id)}>
                  <Pencil size={14} />
                </SmallButton>
                <SmallButton label={`Delete ${board.name}`} onClick={() => p.removeBoard(board.id)}>
                  <Trash2 size={14} />
                </SmallButton>
              </Row>
            ),
          )}
        </ul>
      </div>

      <section aria-label="Favorites" className="border-b border-edge p-3">
        <h2 className="mb-1 px-2 text-[13px] font-semibold text-muted">Favorites</h2>
        {favorites.length === 0 ? (
          <p className="px-2 text-sm text-muted">Star a PDF to keep it here</p>
        ) : (
          <ul className="max-h-48 overflow-y-auto">
            {favorites.map((file) => (
              <Row
                key={file.id}
                icon={<FileText size={16} />}
                name={withoutPdf(file.name)}
                active={p.selected?.id === file.id}
                onClick={() => p.select({ type: 'file', id: file.id })}
                drag={{
                  ...reorder.grip(FAVORITES, file.id, favorites.map((f) => f.id)),
                  ...reorder.slot(FAVORITES, file.id),
                }}
              >
                <SmallButton label={`Unstar ${file.name}`} onClick={() => p.toggleFavorite(file.id)}>
                  <Star size={15} className="fill-current" />
                </SmallButton>
              </Row>
            ))}
          </ul>
        )}
      </section>

      <div className="flex-1 overflow-y-auto px-3 pb-4">
        {groupList()}
        <div className="mt-3">
          {newGroupBox() ?? (
            <button
              type="button"
              onClick={() => setEditing(NEW_GROUP)}
              className="flex h-9 w-full items-center gap-2 rounded-md border border-dashed border-muted/60 px-3 text-sm font-semibold hover:bg-line/50"
            >
              <Plus size={17} /> New group
            </button>
          )}
        </div>
      </div>
    </nav>
  )
}

const FAVORITES = 'favorites'
const NEW_GROUP = 'new-group:'
const withoutPdf = (name: string) => name.replace(/\.pdf$/i, '')

type RowProps = { icon: ReactNode; name: string; active: boolean; onClick: () => void; children: ReactNode; drag?: HTMLAttributes<HTMLLIElement> }

function Row({ icon, name, active, onClick, children, drag }: RowProps) {
  return (
    <li {...drag} className={`group flex items-center rounded-md ${active ? 'bg-line/80 font-semibold' : 'text-muted hover:bg-line/40 hover:text-text'}`}>
      <button
        type="button"
        title={name}
        aria-current={active || undefined}
        onClick={onClick}
        className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-md px-2 text-left text-sm"
      >
        <span className="shrink-0 text-muted">{icon}</span>
        <span className="truncate">{name}</span>
      </button>
      <span className="hidden shrink-0 group-focus-within:flex group-hover:flex pointer-coarse:flex">{children}</span>
    </li>
  )
}

function SmallButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="grid size-7 shrink-0 place-items-center rounded text-muted hover:text-text"
    >
      {children}
    </button>
  )
}

type NameInputProps = { initial: string; placeholder?: string; onDone: (name: string) => void }

function NameInput({ initial, placeholder = 'Name', onDone }: NameInputProps) {
  const [value, setValue] = useState(initial)
  return (
    <input
      autoFocus
      aria-label={placeholder}
      placeholder={placeholder}
      value={value}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => onDone(value.trim())}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') onDone('')
      }}
      className="h-9 w-full rounded-md border border-ink bg-transparent px-2 text-sm outline-none"
    />
  )
}
