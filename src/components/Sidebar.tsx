import { FileText, Pencil, Plus, Presentation, Trash2, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import type { Library } from '../lib/store'
import { IconButton } from './ui'

export type Selection = { type: 'board' | 'file'; id: string }

type Props = {
  library: Library
  selected: Selection | null
  select: (selection: Selection) => void
  addBoard: () => void
  renameBoard: (id: string, name: string) => void
  removeBoard: (id: string) => void
  addGroup: (name: string) => void
  renameGroup: (id: string, name: string) => void
  removeGroup: (id: string) => void
  addFiles: (groupId: string) => void
  removeFile: (id: string) => void
  canLinkFiles: boolean
}

export function Sidebar(p: Props) {
  const [editing, setEditing] = useState<string | null>(null)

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

  return (
    <nav aria-label="Library" className="flex w-64 shrink-0 flex-col border-r border-line bg-panel">
      <div className="border-b border-line p-3">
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

      <div className="flex-1 overflow-y-auto pb-4">
        {p.library.groups.map((group) => (
          // The colored edge is the group's binder tab.
          <section
            key={group.id}
            aria-label={group.name}
            className="mt-3 border-l-[5px] pr-3 pl-2"
            style={{ borderColor: group.color }}
          >
            {editing === group.id ? (
              nameBox(group.id, group.name, (name) => p.renameGroup(group.id, name))
            ) : (
              <div className="group flex items-center">
                <h2 className="mr-auto min-w-0 pl-2 text-[15px] leading-tight font-bold wrap-break-word">
                  {group.name}
                </h2>
                <SmallButton label={`Rename ${group.name}`} onClick={() => setEditing(group.id)}>
                  <Pencil size={14} />
                </SmallButton>
                <SmallButton label={`Remove ${group.name}`} onClick={() => p.removeGroup(group.id)}>
                  <Trash2 size={14} />
                </SmallButton>
                <IconButton
                  label={`Add PDFs to ${group.name}`}
                  disabled={!p.canLinkFiles}
                  onClick={() => p.addFiles(group.id)}
                >
                  <Plus size={18} />
                </IconButton>
              </div>
            )}
            {group.files.length === 0 ? (
              <p className="pl-2 text-sm text-muted">Press + to add PDFs</p>
            ) : (
              <ul>
                {group.files.map((file) => (
                  <Row
                    key={file.id}
                    icon={<FileText size={16} />}
                    name={file.name.replace(/\.pdf$/i, '')}
                    active={p.selected?.id === file.id}
                    onClick={() => p.select({ type: 'file', id: file.id })}
                  >
                    <SmallButton label={`Remove ${file.name} from group`} onClick={() => p.removeFile(file.id)}>
                      <X size={15} />
                    </SmallButton>
                  </Row>
                ))}
              </ul>
            )}
          </section>
        ))}
        <div className="mt-3 px-3">
          {editing === 'new-group' ? (
            <NameInput
              initial=""
              placeholder="Class name"
              onDone={(name) => {
                setEditing(null)
                if (name) p.addGroup(name)
              }}
            />
          ) : (
            <button
              type="button"
              onClick={() => setEditing('new-group')}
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

type RowProps = { icon: ReactNode; name: string; active: boolean; onClick: () => void; children: ReactNode }

function Row({ icon, name, active, onClick, children }: RowProps) {
  return (
    <li className={`group flex items-center rounded-md ${active ? 'bg-line/80 font-semibold' : 'hover:bg-line/40'}`}>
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
      {children}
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
      className="grid size-7 shrink-0 place-items-center rounded text-muted opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 hover:text-text pointer-coarse:opacity-100"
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
