/**
 * A page or text file not saved as UTF-8 comes into an import as its letters (third audit, import 3). Every file was
 * read as UTF-8, so a Windows-1252 page came in as `Caf� cr�me` and a UTF-16 text file as a NUL between each letter,
 * and once written into the vault as UTF-8 no Convert to UTF-8 (decision 481) could bring the letters back.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { importedText } from '../../src/main/vault/legacy-text'

const latin = (text: string): Uint8Array => new Uint8Array(Buffer.from(text, 'latin1'))
const utf16le = (text: string): Uint8Array => new Uint8Array([0xff, 0xfe, ...Buffer.from(text, 'utf16le')])

describe('a file read for an import (third audit, import 3)', () => {
  it('reads a page in the charset its own head names', () => {
    const page = '<html><head><meta charset="windows-1252"></head><body>Café crème</body></html>'
    expect(importedText(latin(page), true)).toBe(page)
    const declared = '<meta http-equiv="Content-Type" content="text/html; charset=ISO-8859-1"><p>naïve</p>'
    expect(importedText(latin(declared), true)).toBe(declared)
  })

  it('reads text with a UTF-16 byte order mark as UTF-16, whatever a page says', () => {
    expect(importedText(utf16le('Notepad’s “Unicode”'), false)).toBe('Notepad’s “Unicode”')
    expect(importedText(utf16le('<meta charset="windows-1252">é'), true)).toBe('<meta charset="windows-1252">é')
    const bigEndian = new Uint8Array([0xfe, 0xff, ...Buffer.from('Grüße', 'utf16le').swap16()])
    expect(importedText(bigEndian, false)).toBe('Grüße')
  })

  it('reads UTF-8 as UTF-8, and anything else as Windows-1252', () => {
    expect(importedText(new TextEncoder().encode('Café ✓'), false)).toBe('Café ✓')
    expect(importedText(latin('résumé'), false)).toBe('résumé')
    expect(importedText(new TextEncoder().encode('<meta charset="x-unknown">é'), true)).toBe('<meta charset="x-unknown">é')
    expect(importedText(new TextEncoder().encode('<p>é</p>'), true)).toBe('<p>é</p>')
  })
})

describe('a file read for an import, for any text', () => {
  it('reads back what was written, as UTF-8 or as UTF-16', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'grapheme' }), (text) => {
        expect(importedText(new TextEncoder().encode(text), false)).toBe(text)
        expect(importedText(utf16le(text), false)).toBe(text)
      })
    )
  })
})
