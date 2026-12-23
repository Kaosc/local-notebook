import { BookOpen, FileSpreadsheet, FileText, FileType, NotebookText, Projector } from 'lucide-react'
import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { isBook, isMarkdown, officeKind } from '../lib/files'

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean }

export function IconButton({ label, active, className = '', ...props }: IconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      className={`grid size-9 shrink-0 place-items-center rounded-md disabled:opacity-35 ${
        active ? 'bg-ink text-on-ink' : 'enabled:hover:bg-line/60'
      } ${className}`}
      {...props}
    />
  )
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { look?: 'main' | 'plain' | 'danger' }

export function Button({ look = 'plain', className = '', ...props }: ButtonProps) {
  const looks = {
    main: 'bg-ink text-on-ink hover:opacity-90',
    plain: 'border border-line hover:bg-line/50',
    danger: 'border border-danger text-danger hover:bg-danger/10',
  }
  return (
    <button
      type="button"
      className={`inline-flex h-9 items-center justify-center gap-2 rounded-md px-3.5 text-sm font-semibold disabled:opacity-50 ${looks[look]} ${className}`}
      {...props}
    />
  )
}

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => e.target === ref.current && onClose()}
      className="w-[min(26rem,calc(100vw-2rem))] rounded-xl border border-line bg-panel text-text shadow-2xl backdrop:bg-black/70"
    >
      <div className="p-5">
        <h2 className="mb-3 text-lg font-bold">{title}</h2>
        {children}
      </div>
    </dialog>
  )
}

const OFFICE_ICONS = { word: FileType, excel: FileSpreadsheet, powerpoint: Projector }

export function FileIcon({ name, className }: { name: string; className?: string }) {
  const office = officeKind(name)
  const Icon = office ? OFFICE_ICONS[office] : isBook(name) ? BookOpen : isMarkdown(name) ? NotebookText : FileText
  return <Icon size={16} className={className} />
}
