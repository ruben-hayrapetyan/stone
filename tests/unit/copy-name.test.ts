import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { copyName } from '../../src/shared/copy-name'

describe('copyName', () => {
  it('names a note’s copy after it', () => {
    expect(copyName('Plan')).toBe('Plan copy')
  })

  it('names a copy of a copy as one more copy of the note, which the vault then numbers (decision 185)', () => {
    expect(copyName('Plan copy')).toBe('Plan copy')
    expect(copyName('Plan copy 2')).toBe('Plan copy')
    expect(copyName('Plan copy 12')).toBe('Plan copy')
  })

  it('leaves a name that only ends in the word', () => {
    expect(copyName('Photocopy')).toBe('Photocopy copy')
    expect(copyName('copy')).toBe('copy copy')
    expect(copyName('Plan copy2')).toBe('Plan copy2 copy')
  })
})

describe('copyName, for any name', () => {
  it('ends in " copy" and gives the same name for a copy as for its note', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 12 }).filter((name) => !/ copy( \d+)?$/.test(name) && name !== 'copy'), fc.nat(99), (name, n) => {
        expect(copyName(name)).toBe(`${name} copy`)
        expect(copyName(copyName(name))).toBe(copyName(name))
        expect(copyName(`${name} copy ${n + 2}`)).toBe(copyName(name))
      })
    )
  })
})
