/** Small books for the browser test, made here so no one else's book is in the repository. */
import { crc32 } from 'node:zlib'

function zip(files) {
  const parts = []
  const index = []
  let offset = 0
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text)
    const path = Buffer.from(name)
    const common = Buffer.alloc(26) // version, flags, method (stored), time, date, crc, sizes, name length, extra length
    common.writeUInt16LE(20, 0)
    common.writeUInt32LE(crc32(data), 10)
    common.writeUInt32LE(data.length, 14)
    common.writeUInt32LE(data.length, 18)
    common.writeUInt16LE(path.length, 22)
    const entry = Buffer.alloc(16)
    entry.writeUInt32LE(offset, 12)
    index.push(Buffer.from('PK\x01\x02\x14\x00'), common, entry.subarray(2), path)
    parts.push(Buffer.from('PK\x03\x04'), common, path, data)
    offset += 30 + path.length + data.length
  }
  const directory = Buffer.concat(index)
  const end = Buffer.alloc(22)
  end.write('PK\x05\x06', 'latin1')
  end.writeUInt16LE(index.length / 4, 8)
  end.writeUInt16LE(index.length / 4, 10)
  end.writeUInt32LE(directory.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...parts, directory, end])
}

const sentence = 'Transformational leaders move people through a shared picture of what comes next. '
const chapter = (n, extra = '') => `<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Chapter ${n}</title>
<style>p { font-size: 16px; color: #000 }</style></head>
<body><h1 id="top">Chapter ${n}</h1>${extra}${`<p>${sentence.repeat(6)}</p>`.repeat(14)}</body></html>`

/** `hostile` goes into the first chapter. */
export const makeEpub = (hostile) =>
  zip({
    mimetype: 'application/epub+zip',
    'META-INF/container.xml': `<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`,
    'book.opf': `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">test</dc:identifier><dc:title>Leading</dc:title><dc:language>en</dc:language></metadata>
<manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
${[1, 2, 3].map((n) => `<item id="c${n}" href="c${n}.xhtml" media-type="application/xhtml+xml"/>`).join('')}
<item id="js" href="evil.js" media-type="text/javascript"/></manifest>
<spine>${[1, 2, 3].map((n) => `<itemref idref="c${n}"/>`).join('')}</spine></package>`,
    'nav.xhtml': `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Contents</title></head><body><nav epub:type="toc"><ol>${[1, 2, 3].map((n) => `<li><a href="c${n}.xhtml">Chapter ${n}</a></li>`).join('')}</ol></nav></body></html>`,
    'evil.js': 'top.hacked = "file"',
    'c1.xhtml': chapter(1, hostile),
    'c2.xhtml': chapter(2),
    'c3.xhtml': chapter(3),
  })

/** The oldest kind of MOBI: one uncompressed HTML text, cut into records of 4096 bytes. */
export function makeMobi(html, encryption = 0) {
  const text = Buffer.from(html)
  const title = Buffer.from('Old Kindle book')
  const texts = []
  for (let i = 0; i < text.length; i += 4096) texts.push(text.subarray(i, i + 4096))
  const head = Buffer.alloc(16 + 232 + title.length + 4)
  head.writeUInt16BE(1, 0) // no compression
  head.writeUInt32BE(text.length, 4)
  head.writeUInt16BE(texts.length, 8)
  head.writeUInt16BE(4096, 10)
  head.writeUInt16BE(encryption, 12)
  head.write('MOBI', 16)
  head.writeUInt32BE(232, 20) // header length
  head.writeUInt32BE(2, 24) // a book
  head.writeUInt32BE(65001, 28) // UTF-8
  head.writeUInt32BE(1, 32)
  head.writeUInt32BE(6, 36) // version
  head.writeUInt32BE(16 + 232, 84)
  head.writeUInt32BE(title.length, 88)
  head.writeUInt32BE(9, 92) // English
  head.writeUInt32BE(texts.length + 1, 108) // where pictures would start
  head.writeUInt32BE(0xffffffff, 244) // no table of contents
  title.copy(head, 16 + 232)

  const records = [head, ...texts]
  const table = Buffer.alloc(78 + records.length * 8 + 2)
  table.write('old-book', 0)
  table.write('BOOKMOBI', 60)
  table.writeUInt16BE(records.length, 76)
  let offset = table.length
  records.forEach((record, i) => {
    table.writeUInt32BE(offset, 78 + i * 8)
    offset += record.length
  })
  return Buffer.concat([table, ...records])
}
