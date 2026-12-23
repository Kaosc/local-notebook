import { Copy, Save } from 'lucide-react'
import { useEffect, useState } from 'react'
import { allow, pickCopyTarget, writeFile } from '../lib/files'
import { Button, Dialog } from './ui'

type Props = {
  title: string
  handle: FileSystemFileHandle
  copyName: string
  /** Makes the content of the file. Told whether it replaces the original. */
  build: (original: boolean) => Promise<Uint8Array>
  /** After saving to the original, with the file's new timestamp. */
  onSaved: (lastModified: number) => void
  onCopySaved: (copy: FileSystemFileHandle) => Promise<void>
}

/** Saves a document with this button or Ctrl+S, and asks every time: to the original file or to a copy. */
export function SaveButton({ title, handle, copyName, build, onSaved, onCopySaved }: Props) {
  const [saving, setSaving] = useState<'closed' | 'open' | 'busy'>('closed')
  const [error, setError] = useState('')

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 's') return
      e.preventDefault()
      setSaving((s) => (s === 'closed' ? 'open' : s))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const save = async (work: () => Promise<boolean>) => {
    setSaving('busy')
    setError('')
    try {
      setSaving((await work()) ? 'closed' : 'open')
    } catch (e) {
      console.error(e)
      const missing = e instanceof DOMException && e.name === 'NotFoundError'
      const locked = e instanceof DOMException && e.name === 'NoModificationAllowedError'
      setError(
        missing
          ? 'The original file is no longer there. Open it again from the sidebar to reattach it. Your changes are kept.'
          : locked
            ? 'Another program is using this file. Close it there and save again.'
            : e instanceof Error
              ? e.message
              : 'The file could not be saved.',
      )
      setSaving('open')
    }
  }

  const saveOriginal = async () => {
    if (!(await allow(handle, 'readwrite'))) {
      setError('The browser needs your permission to change this file.')
      return false
    }
    await writeFile(handle, await build(true))
    onSaved((await handle.getFile()).lastModified)
    return true
  }

  const saveCopy = async () => {
    const target = await pickCopyTarget(handle, copyName)
    if (!target) return false
    if (await target.isSameEntry(handle)) return saveOriginal()
    await writeFile(target, await build(false))
    await onCopySaved(target)
    return true
  }

  return (
    <>
      <Button look="main" className="ml-2" onClick={() => setSaving('open')}>
        <Save size={17} /> Save
      </Button>
      {saving !== 'closed' && (
        <Dialog title={title} onClose={() => saving !== 'busy' && (setSaving('closed'), setError(''))}>
          <div className="grid gap-2">
            <Button look="main" disabled={saving === 'busy'} onClick={() => save(saveOriginal)}>
              <Save size={17} /> Save to original
            </Button>
            <Button disabled={saving === 'busy'} onClick={() => save(saveCopy)}>
              <Copy size={17} /> Save a copy
            </Button>
          </div>
          <p role={error ? 'alert' : undefined} className={`mt-3 text-sm ${error ? 'text-danger' : 'text-muted'}`}>
            {error || 'A copy is added to the same group and leaves the original unchanged.'}
          </p>
        </Dialog>
      )}
    </>
  )
}
