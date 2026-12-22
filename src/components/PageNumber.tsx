import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'

type Props = { page: number; count: number; goTo: (page: number) => void }

/** "Page 1 of 8" with arrows, where typing another number goes to that page. Pages count from 1 here. */
export function PageNumber({ page, count, goTo }: Props) {
  const [typed, setTyped] = useState<string | null>(null)

  const jump = (text: string) => {
    if (text) goTo(Math.min(count, Math.max(1, Number(text))))
  }

  // Wait for a short pause, so typing 12 does not stop at page 1 on the way.
  useEffect(() => {
    if (!typed) return
    const timer = setTimeout(() => {
      jump(typed)
      setTyped(null) // follow scrolling again
    }, 500)
    return () => clearTimeout(timer)
  }, [typed])

  return (
    <div className="flex items-center gap-2 text-sm text-muted">
      <Arrow label="Previous page" disabled={page <= 1} onClick={() => goTo(page - 1)}>
        <ChevronLeft size={18} />
      </Arrow>
      <label className="inline-flex items-center gap-2.5 whitespace-nowrap">
        Page
        <input
          inputMode="numeric"
          aria-label="Page number"
          title="Type a page number"
          value={typed ?? page}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setTyped(e.target.value.replace(/\D/g, ''))}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
            if (e.key === 'Escape') setTyped(null)
          }}
          onBlur={() => {
            if (typed) jump(typed)
            setTyped(null)
          }}
          style={{ width: `${String(count).length + 4}ch` }}
          className="h-8 min-w-12 rounded-md border border-line bg-transparent text-center font-semibold text-text tabular-nums outline-none hover:border-muted focus:border-ink"
        />
        <span>of {count}</span>
      </label>
      <Arrow label="Next page" disabled={page >= count} onClick={() => goTo(page + 1)}>
        <ChevronRight size={18} />
      </Arrow>
    </div>
  )
}

type ArrowProps = { label: string; disabled: boolean; onClick: () => void; children: ReactNode }

function Arrow({ label, disabled, onClick, children }: ArrowProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="grid size-8 place-items-center rounded-md text-text enabled:hover:bg-line/60 disabled:opacity-35"
    >
      {children}
    </button>
  )
}
