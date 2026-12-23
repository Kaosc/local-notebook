import { useEffect, useState } from 'react'

/** True while Space is held down outside text fields and dialogs. */
export function useSpaceHeld() {
  const [held, setHeld] = useState(false)

  useEffect(() => {
    // Someone moving through the buttons with Tab needs Space to press them.
    let tabbing = false

    const onPointer = () => (tabbing = false)
    const onDown = (e: KeyboardEvent) => {
      if (e.key === 'Tab') tabbing = true
      if (e.code !== 'Space' || tabbing) return
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || document.querySelector('dialog[open]')) return
      e.preventDefault() // no scrolling, and no pressing the last clicked button
      setHeld(true)
    }
    const onUp = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return
      if (!tabbing && e.target instanceof HTMLButtonElement && !e.target.closest('dialog')) e.preventDefault()
      setHeld(false)
    }
    const release = () => setHeld(false)

    window.addEventListener('pointerdown', onPointer, true)
    window.addEventListener('keydown', onDown)
    window.addEventListener('keyup', onUp)
    window.addEventListener('blur', release)
    return () => {
      window.removeEventListener('pointerdown', onPointer, true)
      window.removeEventListener('keydown', onDown)
      window.removeEventListener('keyup', onUp)
      window.removeEventListener('blur', release)
    }
  }, [])

  return held
}
