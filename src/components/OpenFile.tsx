import { useEffect, useState, type ReactNode } from 'react'
import { allow } from '../lib/files'
import { getHandle, type FileLink } from '../lib/store'
import { Header } from './Header'
import { Button } from './ui'

/** What every kind of document gets from the app. */
export type DocumentProps = {
  file: FileLink
  dark: boolean
  toggleDark: () => void
  /** Whether this file is shown dark, whatever the app is. */
  paperDark: boolean
  togglePaper: () => void
  onReattach: () => Promise<boolean>
  onRemove: () => void
}

/** Thrown by a loader that can say why a file does not open. */
export class CannotOpen extends Error {}

type Problem = 'permission' | 'missing' | 'unreadable'

const PROBLEMS: Record<Problem, { title: string; text: string }> = {
  permission: {
    title: 'Allow access to this file',
    text: 'The browser asks again after a restart. Your file and your changes are safe.',
  },
  missing: {
    title: 'File not found',
    text: 'It was moved, renamed or deleted. Reattach it from its new place, or remove it from the group.',
  },
  unreadable: {
    title: 'This file cannot be opened',
    text: 'It may be damaged, copy-protected or need a password to open.',
  },
}

async function read(id: string, ask: boolean): Promise<{ handle: FileSystemFileHandle; file: File } | Problem> {
  const handle = await getHandle(id)
  if (!handle) return 'missing'
  try {
    const allowed = ask ? await allow(handle, 'read') : (await handle.queryPermission({ mode: 'read' })) === 'granted'
    return allowed ? { handle, file: await handle.getFile() } : 'permission'
  } catch (error) {
    return error instanceof DOMException && error.name === 'SecurityError' ? 'permission' : 'missing'
  }
}

type Props<T> = DocumentProps & {
  /** Both must keep their identity between renders. */
  load: (id: string, file: File, handle: FileSystemFileHandle) => Promise<T>
  close: (loaded: T) => void
  children: (loaded: T) => ReactNode
}

/** Gets a linked file from disk and shows its content, or what to do when that does not work. */
export function OpenFile<T>({ file, dark, toggleDark, onReattach, onRemove, load, close, children }: Props<T>) {
  const [result, setResult] = useState<{ loaded: T } | Problem | CannotOpen | null>(null)
  // Clicking a file counts as the go-ahead the browser needs before it can ask for access.
  const [attempt, setAttempt] = useState({ n: 0, ask: navigator.userActivation?.isActive ?? false })

  useEffect(() => {
    let current = true
    let opened: { loaded: T } | undefined
    setResult(null)
    const open = async () => {
      const found = await read(file.id, attempt.ask)
      if (typeof found === 'string') return found
      try {
        return { loaded: await load(file.id, found.file, found.handle) }
      } catch (error) {
        if (error instanceof DOMException && error.name === 'NotFoundError') return 'missing'
        if (error instanceof CannotOpen) return error
        console.error(error)
        return 'unreadable'
      }
    }
    open().then((r) => {
      if (typeof r === 'object' && 'loaded' in r) opened = r
      if (current) setResult(r)
      else if (opened) close(opened.loaded)
    })
    return () => {
      current = false
      if (opened) close(opened.loaded)
    }
  }, [file.id, attempt, load, close])

  if (result && typeof result === 'object' && 'loaded' in result) return children(result.loaded)

  const problem = result instanceof CannotOpen ? 'unreadable' : result

  const retry = () => setAttempt((a) => ({ n: a.n + 1, ask: true }))

  return (
    <section className="flex min-w-0 flex-1 flex-col gap-1.5">
      <Header title={file.name} dark={dark} toggleDark={toggleDark} />
      <div className="sheet grid flex-1 place-items-center bg-desk p-6">
        {problem ? (
          <div className="max-w-sm text-center">
            <h2 className="text-lg font-bold">{PROBLEMS[problem].title}</h2>
            <p className="mt-1 mb-5 text-muted">{result instanceof CannotOpen ? result.message : PROBLEMS[problem].text}</p>
            <div className="flex justify-center gap-2">
              {problem === 'permission' ? (
                <Button look="main" onClick={retry}>
                  Open file
                </Button>
              ) : (
                <>
                  <Button look="main" onClick={async () => (await onReattach()) && retry()}>
                    Reattach
                  </Button>
                  <Button look="danger" onClick={onRemove}>
                    Remove from group
                  </Button>
                </>
              )}
            </div>
          </div>
        ) : (
          <p className="text-muted">Opening {file.name}</p>
        )}
      </div>
    </section>
  )
}
