/** Notepad and PowerShell sometimes write UTF-16, and old Windows files use the local code page. */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes)
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-1254').decode(bytes) // Western European plus the Turkish letters
  }
}

/** The settings some note apps keep at the top of a file, between two lines of dashes. */
export const withoutFrontMatter = (text: string) => text.replace(/^---\n(?:[\w-]+:.*\n|[ \t#-].*\n|\n)*---(?:\n|$)/, '')
