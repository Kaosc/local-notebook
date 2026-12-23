import { Files, FolderSync, type LucideIcon } from 'lucide-react'
import { pickFiles, pickFolder } from '../lib/files'
import { Dialog } from './ui'

type Props = {
  onFiles: (files: FileSystemFileHandle[]) => void
  onFolder: (folder: FileSystemDirectoryHandle) => void
  onClose: () => void
}

/** Asks what goes in a new group. The group is made, and named, from what is picked. */
export function NewGroupDialog({ onFiles, onFolder, onClose }: Props) {
  const chooseFiles = async () => {
    const files = await pickFiles(true)
    if (files.length > 0) onFiles(files)
  }
  const chooseFolder = async () => {
    const folder = await pickFolder()
    if (folder) onFolder(folder)
  }
  return (
    <Dialog title="New group" onClose={onClose}>
      <div className="space-y-2">
        <Choice icon={Files} title="Choose files" text="Pick one or more files for the group." onClick={chooseFiles} />
        <Choice
          icon={FolderSync}
          title="Choose a folder"
          text="The group follows the folder, so files you add to it later show up by themselves."
          onClick={chooseFolder}
        />
      </div>
      <p className="mt-4 text-sm text-muted">The group is named after what you choose. You can rename it later.</p>
    </Dialog>
  )
}

function Choice({ icon: Icon, title, text, onClick }: { icon: LucideIcon; title: string; text: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={title}
      onClick={onClick}
      className="flex w-full items-center gap-4 rounded-lg border border-line p-4 text-left hover:border-muted hover:bg-line/40"
    >
      <Icon size={22} className="shrink-0 text-muted" />
      <span>
        <span className="block font-semibold">{title}</span>
        <span className="mt-0.5 block text-sm text-muted">{text}</span>
      </span>
    </button>
  )
}
