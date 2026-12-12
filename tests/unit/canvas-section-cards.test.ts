/**
 * A canvas card for a part of a note, `"subpath": "#Part two"`, stands for a link to that part: it shows the part and
 * opens at it (PROGRESS.md decision 317). The part was ignored, so the card showed the note's opening words and opened
 * the note at its top.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { cardTarget } from '../../src/renderer/src/lib/canvas-card'

describe('the link a canvas card for part of a note stands for (decision 317)', () => {
  it('names the note and the heading or block', () => {
    expect(cardTarget('Plan.md', '#Part two')).toBe('Plan#Part two')
    expect(cardTarget('Notes/Plan.md', '#^step-2')).toBe('Notes/Plan#^step-2')
  })

  it('is none for a card of the whole note', () => {
    expect(cardTarget('Plan.md', undefined)).toBeNull()
    expect(cardTarget('Plan.md', '')).toBeNull()
    expect(cardTarget('Plan.md', '#')).toBeNull()
  })
})

describe('the link a canvas card for part of a note stands for, for any heading (decision 317)', () => {
  const words = fc.stringMatching(/^[A-Za-z][A-Za-z0-9 ]{0,12}$/)

  it('ends in the heading as the card names it', () => {
    fc.assert(
      fc.property(words, words, (note, heading) => {
        expect(cardTarget(`${note}.md`, `#${heading}`)).toBe(`${note}#${heading}`)
      })
    )
  })
})
