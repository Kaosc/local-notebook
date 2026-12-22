import { useCallback, useState } from 'react'

type State<T> = { past: T[]; present: T; future: T[] }

const LIMIT = 200

export function useHistory<T>(initial: T) {
  const [state, setState] = useState<State<T>>({ past: [], present: initial, future: [] })

  const commit = useCallback(
    (edit: (value: T) => T) =>
      setState((s) => ({ past: [...s.past.slice(-LIMIT), s.present], present: edit(s.present), future: [] })),
    [],
  )
  const undo = useCallback(
    () =>
      setState((s) =>
        s.past.length ? { past: s.past.slice(0, -1), present: s.past.at(-1)!, future: [s.present, ...s.future] } : s,
      ),
    [],
  )
  const redo = useCallback(
    () =>
      setState((s) =>
        s.future.length ? { past: [...s.past, s.present], present: s.future[0], future: s.future.slice(1) } : s,
      ),
    [],
  )

  return { value: state.present, commit, undo, redo, canUndo: state.past.length > 0, canRedo: state.future.length > 0 }
}
