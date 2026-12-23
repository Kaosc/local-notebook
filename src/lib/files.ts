export const canLinkFiles = 'showOpenFilePicker' in window
/** Brave has the file API but ships with it switched off. */
export const isBrave = 'brave' in navigator

const FILE_TYPES = [
  {
    description: 'All supported files',
    accept: {
      'application/pdf': ['.pdf' as const],
      'application/epub+zip': ['.epub' as const],
      'application/x-mobipocket-ebook': ['.mobi' as const],
      'application/vnd.amazon.ebook': ['.azw' as const, '.azw3' as const],
      'text/markdown': ['.md' as const, '.markdown' as const],
      'application/msword': ['.doc' as const, '.dot' as const],
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx' as const, '.docm' as const, '.dotx' as const, '.dotm' as const],
      'application/vnd.ms-excel': ['.xls' as const, '.xlt' as const],
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx' as const, '.xlsm' as const, '.xltx' as const, '.xltm' as const],
      'application/vnd.ms-powerpoint': ['.ppt' as const, '.pps' as const, '.pot' as const],
      'application/vnd.openxmlformats-officedocument.presentationml.presentation': ['.pptx' as const, '.pptm' as const, '.ppsx' as const, '.ppsm' as const, '.potx' as const, '.potm' as const],
    },
  },
]
const EXTENSION = /\.(pdf|epub|mobi|azw3?|md|markdown|do[ct][xm]?|xl[st][xm]?|p[po]t[xm]?|pps[xm]?)$/i
export const canOpen = (name: string) => EXTENSION.test(name)
export const isBook = (name: string) => /\.(epub|mobi|azw3?)$/i.test(name)
export const isMarkdown = (name: string) => /\.(md|markdown)$/i.test(name)
export const officeKind = (name: string) =>
  /\.do[ct][xm]?$/i.test(name)
    ? 'word'
    : /\.xl[st][xm]?$/i.test(name)
      ? 'excel'
      : /\.(p[po]t[xm]?|pps[xm]?)$/i.test(name)
        ? 'powerpoint'
        : null
export const titleOf = (name: string) => name.replace(EXTENSION, '')

const PDF_TYPES = [{ description: 'PDF files', accept: { 'application/pdf': ['.pdf' as const] } }]
const MARKDOWN_TYPES = [{ description: 'Markdown files', accept: { 'text/markdown': ['.md' as const, '.markdown' as const] } }]

const isCancel = (error: unknown) => error instanceof DOMException && error.name === 'AbortError'

/** Returns an empty list when the user cancels. */
export async function pickFiles(multiple: boolean): Promise<FileSystemFileHandle[]> {
  try {
    return await window.showOpenFilePicker({ multiple, types: FILE_TYPES, excludeAcceptAllOption: true })
  } catch (error) {
    if (isCancel(error)) return []
    throw error
  }
}

/** Returns null when the user cancels. */
export async function pickFolder() {
  try {
    return await window.showDirectoryPicker({ mode: 'read' })
  } catch (error) {
    if (isCancel(error)) return null
    throw error
  }
}

/** Returns null when the user cancels. */
export async function pickCopyTarget(original: FileSystemFileHandle, name: string) {
  try {
    const types = isMarkdown(name) ? MARKDOWN_TYPES : PDF_TYPES
    return await window.showSaveFilePicker({ suggestedName: name, startIn: original, types })
  } catch (error) {
    if (isCancel(error)) return null
    throw error
  }
}

/** Must run from a click or key press, or the browser refuses to ask. */
export async function allow(handle: FileSystemFileHandle, mode: 'read' | 'readwrite') {
  if ((await handle.queryPermission({ mode })) === 'granted') return true
  return (await handle.requestPermission({ mode })) === 'granted'
}

export async function writeFile(handle: FileSystemFileHandle, bytes: Uint8Array) {
  // The browser writes to a temporary file and swaps it in on close, so a failure keeps the old file.
  const stream = await handle.createWritable()
  try {
    await stream.write(bytes as Uint8Array<ArrayBuffer>)
    await stream.close()
  } catch (error) {
    await stream.abort().catch(() => {})
    throw error
  }
}
