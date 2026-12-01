import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { hiddenMarkEnd } from '../../src/renderer/src/editor/heading-mark'

describe('hiddenMarkEnd', () => {
  it('hides the space after an opening heading mark with it, so the words start where a paragraph does', () => {
    expect(hiddenMarkEnd('## Tasks', 0, 2)).toBe(3)
    expect(hiddenMarkEnd('#   Wide', 0, 1)).toBe(4)
    expect(hiddenMarkEnd('#\tTabbed', 0, 1)).toBe(2)
  })

  it('leaves a closing mark as it is', () => {
    expect(hiddenMarkEnd('# Title ##', 8, 10)).toBe(10)
  })

  it('leaves a mark with nothing after it', () => {
    expect(hiddenMarkEnd('##', 0, 2)).toBe(2)
  })
})

describe('hiddenMarkEnd, for any heading', () => {
  it('ends on the first character of the words, or on the mark when it is not at the start', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 6 }), fc.stringMatching(/^[ \t]{1,4}$/), fc.stringMatching(/^[A-Za-z][A-Za-z ]{0,8}$/), (level, gap, words) => {
        const line = `${'#'.repeat(level)}${gap}${words}`
        expect(line.slice(hiddenMarkEnd(line, 0, level))).toBe(words)
        expect(hiddenMarkEnd(line, 1, level)).toBe(level)
      })
    )
  })
})
