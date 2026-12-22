export type TocItem = { label?: string; href?: string; subitems?: TocItem[] | null }
export type Book = {
  toc?: TocItem[] | null
  rendition?: { layout?: string }
  /** Fires `data` (detail: { data, type }) for each page and picture. Changing `data` changes what is shown. */
  transformTarget?: EventTarget
  destroy?: () => void
}
export type Place = { fraction?: number; cfi: string; tocItem?: TocItem | null }

/** Fires `relocate` (detail: Place), `load` (detail: { doc }) and `external-link` (detail: { href_ }). */
export class View extends HTMLElement {
  renderer?: HTMLElement & { setStyles?: (css: string) => void }
  isFixedLayout: boolean
  open(book: Book): Promise<void>
  close(): void
  init(at: { lastLocation?: string; showTextStart?: boolean }): Promise<void>
  goTo(target: string): Promise<unknown>
  goLeft(): Promise<void>
  goRight(): Promise<void>
}
export function makeBook(file: File): Promise<Book>
