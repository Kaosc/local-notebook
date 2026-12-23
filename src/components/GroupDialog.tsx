import { FolderSync } from 'lucide-react'
import { useState } from 'react'
import { canLinkFiles, pickFolder } from '../lib/files'
import type { Group } from '../lib/store'
import { Button, Dialog } from './ui'

/** `folder` is a newly picked folder, null to unlink, or undefined to leave it as it is. */
export type GroupEdit = { name: string; folder?: FileSystemDirectoryHandle | null }

type Props = {
  group: Group
  onSave: (edit: GroupEdit) => void
  onRemove: () => void
  onClose: () => void
}

export function GroupDialog({ group, onSave, onRemove, onClose }: Props) {
  const [name, setName] = useState(group.name)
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
          onSave({ name: name.trim() || group.name, folder })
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
        {group.fromFolder && (
          <p className="mt-4 text-sm text-muted">This group follows the subfolder "{group.folder?.name}" on your PC.</p>
        )}
        {canLinkFiles && !group.fromFolder && (
          <section aria-labelledby="linked-folder" className="mt-5">
            <h3 id="linked-folder" className="text-sm font-semibold">
              Linked folder
            </h3>
            <p className="mt-0.5 text-sm text-muted">
              PDFs, Office files, books and Markdown files in this folder on your PC show up here by themselves. Subfolders that have any become groups inside this one.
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
