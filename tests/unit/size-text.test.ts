import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { sizeText } from '../../src/renderer/src/lib/size-text'

describe('sizeText (decisions 170 and 178)', () => {
  it('gives a small file’s size in bytes, where it said “0.0 kB” or “0 KB”', () => {
    expect(sizeText(0)).toBe('0 bytes')
    expect(sizeText(1)).toBe('1 byte')
    expect(sizeText(40)).toBe('40 bytes')
    expect(sizeText(1023)).toBe('1023 bytes')
  })

  it('gives kB from a kilobyte, and MB from a megabyte', () => {
    expect(sizeText(1024)).toBe('1.0 kB')
    expect(sizeText(1536)).toBe('1.5 kB')
    expect(sizeText(3 * 1024 * 1024)).toBe('3.0 MB')
  })
})

describe('sizeText, for any size', () => {
  it('says bytes below a kilobyte and never shows a size of nought in a larger unit', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 50 * 1024 * 1024 }), (bytes) => {
        const text = sizeText(bytes)
        expect(text.endsWith('byte') || text.endsWith('bytes')).toBe(bytes < 1024)
        expect(text).not.toMatch(/^0\.0 /)
      })
    )
  })
})
