import { FolderSync, FolderX } from 'lucide-react'
import type { FolderState } from '../lib/folder-sync'

type Props = { state?: FolderState; folder: string; onAllow: () => void; onEdit: () => void }

/** Shown in a group only when its linked folder needs the user. */
export function FolderNotice({ state, folder, onAllow, onEdit }: Props) {
  if (state !== 'permission' && state !== 'missing') return null
  const blocked = state === 'permission'
  const Icon = blocked ? FolderSync : FolderX
  return (
    <button
      type="button"
      title={
        blocked
          ? `The browser needs your permission to look for new files in "${folder}"`
          : `"${folder}" was moved or deleted. Link it again.`
      }
      onClick={blocked ? onAllow : onEdit}
      className="my-1 flex min-h-9 w-full items-center gap-2 rounded-md border border-line px-2 py-1 text-left text-sm font-semibold hover:bg-line/50"
    >
      <Icon size={16} className="shrink-0" />
      {blocked ? 'Sync folder' : 'Folder not found'}
    </button>
  )
}
