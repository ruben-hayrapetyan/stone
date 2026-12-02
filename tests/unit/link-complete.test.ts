import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { linkInsertion } from '../../src/renderer/src/lib/link-complete'

describe('linkInsertion', () => {
  it('uses the brackets typing [[ already closed, and puts the caret after them', () => {
    expect(linkInsertion('Long note', ']] and more')).toEqual({ insert: 'Long note', caret: 11 })
  })

  it('closes a link that has no closing brackets yet', () => {
    expect(linkInsertion('Long note', '')).toEqual({ insert: 'Long note]]', caret: 11 })
    expect(linkInsertion('Long note', ' after')).toEqual({ insert: 'Long note]]', caret: 11 })
  })

  it('adds the one bracket missing from a half-closed link', () => {
    expect(linkInsertion('Long note', '] after')).toEqual({ insert: 'Long note]', caret: 11 })
  })
})

describe('linkInsertion, for any name and text after', () => {
  it('always leaves the link closed with the caret straight after the brackets', () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[A-Za-z0-9 ]{1,15}$/), fc.stringMatching(/^[\] a-z]{0,6}$/), (label, after) => {
        const { insert, caret } = linkInsertion(label, after)
        const result = `[[${insert}${after}`
        expect(result.startsWith(`[[${label}]]`)).toBe(true)
        expect(caret).toBe(label.length + 2)
      })
    )
  })
})
