import { FolderSync } from 'lucide-react'
import { useState } from 'react'
import { canLinkFiles, pickFolder } from '../lib/files'
import type { Group } from '../lib/store'
import { Button, Dialog } from './ui'

export const DEFAULT_GROUP_COLOR = '#8c8c8c'

const PALETTE = [
  ['White', '#ffffff'],
  ['Gray', DEFAULT_GROUP_COLOR],
  ['Black', '#000000'],
  ['Red', '#d2283c'],
  ['Orange', '#e07800'],
  ['Yellow', '#e0a100'],
  ['Green', '#1c8a4b'],
  ['Teal', '#0f9a9a'],
  ['Blue', '#2f7fd6'],
  ['Violet', '#8a4fc7'],
  ['Pink', '#c2478d'],
] as const

/** `folder` is a newly picked folder, null to unlink, or undefined to leave it as it is. */
export type GroupEdit = Pick<Group, 'name' | 'color'> & { folder?: FileSystemDirectoryHandle | null }

type Props = {
  group: Group
  onSave: (edit: GroupEdit) => void
  onRemove: () => void
  onClose: () => void
}

export function GroupDialog({ group, onSave, onRemove, onClose }: Props) {
  const [name, setName] = useState(group.name)
  const [color, setColor] = useState(group.color)
  const [folder, setFolder] = useState<GroupEdit['folder']>()
  const folderName = folder === undefined ? group.folder?.name : folder?.name

  const chooseFolder = async () => {
    const picked = await pickFolder()
    if (picked) setFolder(picked)
  }

  return (
    <Dialog title="Edit group" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          onSave({ name: name.trim() || group.name, color, folder })
        }}
      >
        <label className="block text-sm font-semibold">
          Name
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1 h-10 w-full rounded-md border border-line bg-transparent px-3 text-base font-normal"
          />
        </label>
        <fieldset className="mt-4">
          <legend className="text-sm font-semibold">Marker color</legend>
          <div className="mt-2 flex flex-wrap gap-2.5">
            {PALETTE.map(([label, value]) => (
              <label key={value} title={label} className="cursor-pointer">
                <input
                  type="radio"
                  name="color"
                  aria-label={label}
                  checked={color === value}
                  onChange={() => setColor(value)}
                  className="peer sr-only"
                />
                <span
                  className="block size-7 rounded-full border border-muted/60 outline-offset-2 outline-ink peer-checked:outline-2 peer-focus-visible:outline-3"
                  style={{ background: value }}
                />
              </label>
            ))}
          </div>
        </fieldset>
        {canLinkFiles && (
          <section aria-labelledby="linked-folder" className="mt-5">
            <h3 id="linked-folder" className="text-sm font-semibold">
              Linked folder
            </h3>
            <p className="mt-0.5 text-sm text-muted">
              PDFs you put in this folder on your PC show up in the group by themselves.
            </p>
            <div className="mt-2 flex items-center gap-2">
              {folderName ? (
                <>
                  <FolderSync size={18} className="shrink-0 text-muted" />
                  <span title={folderName} className="mr-auto min-w-0 truncate">
                    {folderName}
                  </span>
                  <Button onClick={chooseFolder}>Change</Button>
                  <Button onClick={() => setFolder(group.folder ? null : undefined)}>Unlink</Button>
                </>
              ) : (
                <Button onClick={chooseFolder}>
                  <FolderSync size={17} /> Link a folder
                </Button>
              )}
            </div>
          </section>
        )}
        <div className="mt-6 flex gap-2">
          <Button look="danger" className="mr-auto" onClick={onRemove}>
            Remove group
          </Button>
          <Button onClick={onClose}>Cancel</Button>
          <Button look="main" type="submit">
            Save
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
