/**
 * Tag suggestions open only where the index would count a tag (third audit, editor 4). They opened for a `#` anywhere,
 * with nothing after it, so `I write C#` then Enter wrote `C#a`, the first tag, and no new line.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { tagBeingTyped } from '@shared/note-tags'

describe('the tag being typed before the caret (third audit, editor 4)', () => {
  it('starts after a `#` at the line’s start or after a space, once a character follows it', () => {
    expect(tagBeingTyped('#pro')).toBe(1)
    expect(tagBeingTyped('see #pro')).toBe(5)
    expect(tagBeingTyped('see\t#proj/al')).toBe(5)
    expect(tagBeingTyped('see #हिन्')).toBe(5)
  })

  it('is none for a `#` inside a word, a link or a heading, or with nothing after it yet', () => {
    for (const before of ['I write C#', 'C#a', '(Target.md#par', 'issue #', '#', '## Heading', 'see #pro ', 'x'])
      expect(tagBeingTyped(before)).toBeNull()
  })
})

describe('the tag being typed, for any text before a tag', () => {
  it('starts right after the `#` that follows the space', () => {
    const word = fc.stringMatching(/^[a-z][a-z0-9_/-]{0,8}$/)
    fc.assert(
      fc.property(fc.stringMatching(/^[a-zA-Z .,]{0,12}$/), word, (text, tag) => {
        const before = `${text} #${tag}`
        expect(tagBeingTyped(before)).toBe(text.length + 2)
      })
    )
  })
})
