import { expect, test } from 'vitest'
import { decodeText, withoutFrontMatter } from '../src/lib/text'

test('reads the ways Windows writes text', () => {
  const utf8 = new TextEncoder().encode('Işık ağacı')
  expect(decodeText(utf8)).toBe('Işık ağacı')
  expect(decodeText(Uint8Array.of(0xef, 0xbb, 0xbf, ...utf8))).toBe('Işık ağacı')
  expect(decodeText(Uint8Array.of(0xff, 0xfe, 0x5f, 0x01))).toBe('ş')
  expect(decodeText(Uint8Array.of(0x49, 0xfe, 0xfd, 0x6b))).toBe('Işık')
})

test('hides front matter and nothing else', () => {
  expect(withoutFrontMatter('---\ntitle: Notes\ntags:\n  - a\n---\n# Hi')).toBe('# Hi')
  expect(withoutFrontMatter('---\nJust a line\n---\n# Hi')).toBe('---\nJust a line\n---\n# Hi')
  expect(withoutFrontMatter('# Hi\n---\na: b\n---\n')).toBe('# Hi\n---\na: b\n---\n')
})
