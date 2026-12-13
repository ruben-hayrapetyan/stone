import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { decodeLegacy, isUtf8Text, notUtf8Message } from '../../src/main/vault/legacy-text'

const bytes = (...values: number[]): Uint8Array => Uint8Array.from(values)
const ascii = (text: string): number[] => [...text].map((letter) => letter.charCodeAt(0))

describe('isUtf8Text', () => {
  it('takes UTF-8, and nothing at all, as UTF-8', () => {
    expect(isUtf8Text(new TextEncoder().encode('Café — naïve ✓'))).toBe(true)
    expect(isUtf8Text(bytes())).toBe(true)
  })

  it('tells a Windows-1252 note, whose é is a byte no UTF-8 holds alone', () => {
    expect(isUtf8Text(bytes(...ascii('Caf'), 0xe9))).toBe(false)
  })
})

describe('decodeLegacy', () => {
  it('reads Windows-1252, as older Windows tools saved text', () => {
    expect(decodeLegacy(bytes(...ascii('Caf'), 0xe9, 0x20, 0x80, 0x35))).toBe('Café €5')
  })

  it('reads UTF-16 by its byte order mark, either way round', () => {
    expect(decodeLegacy(bytes(0xff, 0xfe, 0x48, 0x00, 0xe9, 0x00))).toBe('Hé')
    expect(decodeLegacy(bytes(0xfe, 0xff, 0x00, 0x48, 0x00, 0xe9))).toBe('Hé')
  })
})

describe('notUtf8Message', () => {
  it('names the note and says how to edit it', () => {
    expect(notUtf8Message('Old.md')).toBe(
      '“Old.md” is not saved as UTF-8, so Stone leaves it as it is rather than lose its letters. ' +
        'Open it and choose Convert to UTF-8 to edit it.'
    )
  })
})

describe('isUtf8Text, for any text', () => {
  it('takes any text written as UTF-8 as UTF-8', () => {
    fc.assert(fc.property(fc.string({ unit: 'grapheme' }), (text) => isUtf8Text(new TextEncoder().encode(text))))
  })

  it('reads back any Windows-1252 letters as written', () => {
    const latin = fc.string({ unit: fc.constantFrom(...'aéüÑß ç€–—'.split('')) })
    const cp1252: Record<string, number> = { '€': 0x80, '–': 0x96, '—': 0x97 }
    fc.assert(
      fc.property(latin, (text) => {
        const encoded = Uint8Array.from([...text].map((letter) => cp1252[letter] ?? letter.charCodeAt(0)))
        expect(decodeLegacy(encoded)).toBe(text)
      })
    )
  })
})
