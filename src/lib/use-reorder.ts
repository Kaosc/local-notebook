import { useState, type DragEvent, type KeyboardEvent } from 'react'

type Item = { list: string; id: string }

/**
 * Drag and drop within a list. Several lists can share one hook, and an item only drops into its own.
 * Alt with the up or down arrow does the same from the keyboard.
 */
export function useReorder(onMove: (item: Item, target: string, after: boolean) => void) {
  const [dragged, setDragged] = useState<Item | null>(null)
  const [over, setOver] = useState<{ id: string; after: boolean } | null>(null)
  const clear = () => {
    setDragged(null)
    setOver(null)
  }

  /** For the part the user grabs. `ids` is the whole list in order. */
  const grip = (list: string, id: string, ids: string[]) => ({
    draggable: true,
    onDragStart: (e: DragEvent) => {
      e.dataTransfer.effectAllowed = 'move'
      e.dataTransfer.setData('text/plain', '')
      setDragged({ list, id })
    },
    onDragEnd: clear,
    onKeyDown: (e: KeyboardEvent) => {
      if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return
      e.preventDefault()
      const after = e.key === 'ArrowDown'
      const target = ids[ids.indexOf(id) + (after ? 1 : -1)]
      if (target) onMove({ list, id }, target, after)
    },
  })

  /** For the whole item. Items of other lists let the event pass, so a group can sit inside another. */
  const slot = (list: string, id: string) => ({
    'data-drop': over?.id === id && dragged?.list === list ? (over.after ? 'after' : 'before') : undefined,
    onDragOver: (e: DragEvent) => {
      if (dragged?.list !== list) return
      e.preventDefault()
      e.stopPropagation()
      const box = e.currentTarget.getBoundingClientRect()
      const after = e.clientY > box.top + box.height / 2
      if (dragged.id === id) setOver(null)
      else if (over?.id !== id || over.after !== after) setOver({ id, after })
    },
    onDrop: (e: DragEvent) => {
      if (dragged?.list !== list) return
      e.preventDefault()
      e.stopPropagation()
      if (over?.id === id) onMove(dragged, id, over.after)
      clear()
    },
  })

  return { grip, slot, onDragOver: () => over && setOver(null) }
}
