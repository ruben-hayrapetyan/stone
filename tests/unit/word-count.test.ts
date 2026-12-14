import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { countWords } from '../../src/shared/word-count'

describe('countWords', () => {
  it('counts words, with apostrophes and hyphens inside one', () => {
    expect(countWords("Don't stop the well-known show, 2 times.")).toBe(7)
    expect(countWords('It’s O’Brien’s')).toBe(2)
  })

  it('leaves out the frontmatter and markdown marks', () => {
    expect(countWords('---\ntags: [a, b]\n---\n# Title\n\n- [ ] one **two**\n')).toBe(3)
  })

  it('leaves out frontmatter written with Windows line endings', () => {
    expect(countWords('---\r\ntags: [a, b]\r\n---\r\nOne two\r\n')).toBe(2)
    expect(countWords('---\ntitle: A\n--- \nBody\n')).toBe(1)
  })

  it('leaves out code blocks, which are not prose', () => {
    expect(countWords('Run this:\n\n```js\nconst x = 1\n```\n\nDone.')).toBe(3)
    expect(countWords('Before\n```\nnever closed code')).toBe(1)
  })

  it('reads code blocks as the note does, by the fence rule (decision 260)', () => {
    expect(countWords('```\ncode here\n````\nafter words')).toBe(2)
    expect(countWords('~~~\ncode\n~~~~\nafter words')).toBe(2)
    expect(countWords('   ```\ncode here\n   ```\nafter words')).toBe(2)
    expect(countWords('````\n```\nstill code\n````\nafter words')).toBe(2)
    expect(countWords('```\r\ncode here\r\n```\r\nafter words\r\n')).toBe(2)
  })

  it('counts a rule or a dash between words as no word', () => {
    expect(countWords('one -- two\n\n---\n\nthree - four')).toBe(4)
  })

  it('counts nothing in an empty note or one of marks only', () => {
    expect(countWords('')).toBe(0)
    expect(countWords('# \n---\n> ')).toBe(0)
  })

  it('counts a list item or a task by its text, not its number or tick (decision 202)', () => {
    expect(countWords('- [x] Done thing\n- [ ] Open one\n1. [/] Half way\n* [-] Dropped')).toBe(7)
    expect(countWords('1. Apples\n  2) Pears\n\nIn 2026 we ate 3.')).toBe(7)
  })

  it('counts a link by its text, not its address (decision 202)', () => {
    expect(countWords('See [the plan](Plans/My%20Plan.md "a title") and ![a chart](/A/c%20(1).png).')).toBe(6)
    expect(countWords('Ask [[Plans/Plan|the plan]] or [[Site]].')).toBe(5)
  })

  it('counts a bare web address as one word (decision 202)', () => {
    expect(countWords('Go to https://example.org/a-b?x=1 now, or <mailto:ann@example.org>.')).toBe(6)
  })

  it('counts words in any script', () => {
    expect(countWords('Привет мир γειά')).toBe(3)
  })
})

describe('a word with combining marks in it (decision 278)', () => {
  it('counts as one word', () => {
    expect(countWords('हिन्दी भाषा')).toBe(2)
    expect(countWords('e\u0301te\u0301 à Paris')).toBe(3)
  })
})

describe('countWords, for any words', () => {
  it('counts words joined by spaces and punctuation', () => {
    fc.assert(
      fc.property(fc.array(fc.stringMatching(/^[a-zA-Z]{1,8}$/), { maxLength: 30 }), fc.constantFrom(' ', ', ', '. ', '\n'), (words, gap) => {
        expect(countWords(words.join(gap))).toBe(words.length)
      })
    )
  })

  it('counts the same when a word is made a link to any address', () => {
    fc.assert(
      fc.property(fc.array(fc.stringMatching(/^[a-zA-Z]{1,8}$/), { minLength: 1, maxLength: 12 }), fc.nat(), fc.webUrl().filter((url) => !/[()]/.test(url)), (words, at, address) => {
        const linked = words.map((word, i) => (i === at % words.length ? `[${word}](${address})` : word))
        expect(countWords(linked.join(' '))).toBe(words.length)
      })
    )
  })

  it('counts the same with a code block added anywhere between paragraphs', () => {
    fc.assert(
      fc.property(fc.array(fc.stringMatching(/^[a-z]{1,8}( [a-z]{1,8}){0,4}$/), { minLength: 1, maxLength: 6 }), fc.nat(), fc.stringMatching(/^[a-z =1-9]{0,20}$/), (paragraphs, at, code) => {
        const plain = paragraphs.join('\n\n')
        const withCode = [...paragraphs.slice(0, at % (paragraphs.length + 1)), '```\n' + code + '\n```', ...paragraphs.slice(at % (paragraphs.length + 1))].join('\n\n')
        expect(countWords(withCode)).toBe(countWords(plain))
      })
    )
  })
})

// A block id, a titled callout's type and a nested tag's parts were counted, though no reader sees them
// (decision 595).
describe('countWords, for markup the note shows otherwise (decision 595)', () => {
  it('leaves out a block id at the end of a line, which the note hides', () => {
    expect(countWords('Alpha beta. ^block-one')).toBe(2)
    expect(countWords('Alpha beta.\t^b1  \nGamma')).toBe(3)
  })

  it('still counts a caret word that is no block id, inside a line', () => {
    expect(countWords('Alpha ^beta gamma')).toBe(3)
  })

  it('leaves out a titled callout’s type, shown by its tint, and counts an untitled one’s, its title', () => {
    expect(countWords('> [!warning] Careful now\n> Gamma.')).toBe(3)
    expect(countWords('> [!warning]-  Careful\n> Gamma.')).toBe(2)
    expect(countWords('> > [!tip] Nested title')).toBe(2)
    expect(countWords('> [!warning]\n> Gamma.')).toBe(2)
    expect(countWords('> [!warning]+ \n> Gamma.')).toBe(2)
  })

  it('counts a tag as one word, however deep it nests, and a number after # as the number', () => {
    expect(countWords('#tag/sub and #a/b/c')).toBe(3)
    expect(countWords('Fixed in #123 today')).toBe(4)
  })

  it('counts the audit’s note as a reader sees it: two words, the callout’s title, one, and the tag', () => {
    expect(countWords('Alpha beta. ^block-one\n\n> [!warning]\n> Gamma.\n\n#tag/sub')).toBe(5)
  })
})
