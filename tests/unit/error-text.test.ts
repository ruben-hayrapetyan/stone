import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { errorText } from '../../src/shared/error-text'

describe('errorText', () => {
  it('sends an ordinary error’s message as it is', () => {
    expect(errorText(new Error("EBUSY: resource busy, open '/Vault/Plan.md'"))).toBe("EBUSY: resource busy, open '/Vault/Plan.md'")
  })

  it('keeps the kind of a mistake in the code, so the window can say it is a bug', () => {
    expect(errorText(new TypeError("Cannot read properties of undefined (reading 'x')"))).toBe(
      "TypeError: Cannot read properties of undefined (reading 'x')"
    )
    expect(errorText(new ReferenceError('y is not defined'))).toBe('ReferenceError: y is not defined')
    expect(errorText(new RangeError('Invalid array length'))).toBe('RangeError: Invalid array length')
  })

  it('reads something thrown that is not an error', () => {
    expect(errorText('plain words')).toBe('plain words')
    expect(errorText(undefined)).toBe('undefined')
  })
})

describe('errorText, for any message', () => {
  it('ends with the message, whatever kind of error carried it', () => {
    fc.assert(
      fc.property(fc.constantFrom(Error, TypeError, ReferenceError, RangeError, SyntaxError), fc.string(), (Kind, message) => {
        expect(errorText(new Kind(message)).endsWith(message)).toBe(true)
      })
    )
  })
})
