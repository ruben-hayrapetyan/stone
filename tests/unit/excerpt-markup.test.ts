/**
 * The markup a note's excerpt leaves out, as the editor hides it (PROGRESS.md decision 382). The line under a note's
 * name in the palette, the link panels and canvas cards showed the tags Stone itself writes for underline, raised
 * and lowered text and colour, a rule's dashes or stars, and an address's angle brackets; and a numbered task's
 * number and box, which a bulleted task's line leaves out.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { noteExcerpt } from '../../src/shared/note-excerpt'

const excerpt = (body: string): string => noteExcerpt(body, 'Other.md')

describe('a note’s excerpt (decision 382)', () => {
  it('leaves out the tags Stone writes for underline, raised or lowered text and colour, keeping the words', () => {
    const body =
      'A <u>line</u>, H<sub>2</sub>O, E=mc<SUP>2</SUP>, <span style="color:#e03">red</span> and ' +
      '<mark style="background:#ff0">lit</mark>.'
    expect(excerpt(body)).toBe('A line, H2O, E=mc2, red and lit.')
  })

  it('leaves out the bold, italics and strike tags an import writes where markdown’s marks would not be read', () => {
    expect(excerpt('Read the guide<b>(important)</b>first, a<i>(b)</i>c, d<S>"e"</S>f.')).toBe(
      'Read the guide(important)first, a(b)c, d"e"f.'
    )
  })

  it('leaves out a rule', () => {
    expect(excerpt('Before.\n\n* * *\n\nAfter the rule.\n\n----\n\nAnd dashes.\n\n---\n\n_ _ _\nEnd.')).toBe(
      'Before. After the rule. And dashes. End.'
    )
  })

  it('shows an address in angle brackets without them', () => {
    expect(excerpt('Mail <me@example.com> or see <https://x.com/a>.')).toBe(
      'Mail me@example.com or see https://x.com/a.'
    )
  })

  it('leaves out a numbered task’s number and box, as a bulleted one’s', () => {
    expect(excerpt('1. [ ] first\n2) [x] second\n- [/] third\n3. plain')).toBe('first second third 3. plain')
  })

  it('keeps angle brackets and tags that are no markup, and code as written', () => {
    expect(excerpt('Keep 3 < 4 > 2, <kbd>key</kbd>, <u>open and `<u>x</u>` -- -*-')).toBe(
      'Keep 3 < 4 > 2, <kbd>key</kbd>, <u>open and <u>x</u> -- -*-'
    )
  })
})

describe('a note’s excerpt, for any words in Stone’s tags (decision 382)', () => {
  const tags = ['u', 'sup', 'sub', 'span style="color:#123456"', 'mark style="background:#abcdef"']

  it('is the words alone', () => {
    const parts = fc.array(fc.tuple(fc.stringMatching(/^[a-z]{1,6}$/), fc.constantFrom(...tags)), { minLength: 1 })
    fc.assert(
      fc.property(parts, (words) => {
        const body = words.map(([word, tag]) => `<${tag}>${word}</${tag.split(' ')[0]}>`).join(' ')
        expect(excerpt(body)).toBe(words.map(([word]) => word).join(' '))
      })
    )
  })
})
