/**
 * A key that belongs to an input method still composing text is not a key for the field (PROGRESS.md decision 288).
 * Japanese, Chinese and Korean are typed through one: Enter picks a candidate and Escape drops it, and those keys
 * reach the page like any other.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { composing } from '../../src/renderer/src/lib/composing'

describe('composing', () => {
  it('is true for the Enter that picks a candidate, which Chromium marks as composing', () => {
    expect(composing({ isComposing: true, keyCode: 13 })).toBe(true)
  })

  it('is true for a key the input method took, which Chromium gives the code 229', () => {
    expect(composing({ isComposing: false, keyCode: 229 })).toBe(true)
  })

  it('is false for a key typed with no input method at work', () => {
    expect(composing({ isComposing: false, keyCode: 13 })).toBe(false)
    expect(composing({ isComposing: false, keyCode: 27 })).toBe(false)
  })
})

describe('composing, for any key', () => {
  it('is true exactly when the key is marked composing or was taken by the input method', () => {
    fc.assert(
      fc.property(fc.boolean(), fc.integer({ min: 0, max: 300 }), (isComposing, keyCode) => {
        expect(composing({ isComposing, keyCode })).toBe(isComposing || keyCode === 229)
      })
    )
  })
})
