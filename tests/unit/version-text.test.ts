import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { sizeText, versionLabel, versionsHeading } from '../../src/renderer/src/lib/version-text'

describe('the Versions panel’s words (decision 170)', () => {
  it('gives a small version’s size in bytes, where it said “0.0 kB”', () => {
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

  it('counts one earlier version without a plural', () => {
    expect(versionsHeading(1)).toBe('1 earlier version')
    expect(versionsHeading(4)).toBe('4 earlier versions')
  })

  it('names a version by its day and time, with the year only when it is not this year', () => {
    const now = new Date(2026, 11, 11, 15, 0).getTime()
    expect(versionLabel(new Date(2026, 11, 4, 14, 2).getTime(), now)).not.toContain('2026')
    expect(versionLabel(new Date(2025, 11, 4, 14, 2).getTime(), now)).toContain('2025')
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
