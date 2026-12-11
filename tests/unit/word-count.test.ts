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
  })

  it('leaves out code blocks, which are not prose', () => {
    expect(countWords('Run this:\n\n```js\nconst x = 1\n```\n\nDone.')).toBe(3)
    expect(countWords('Before\n```\nnever closed code')).toBe(1)
  })

  it('counts a rule or a dash between words as no word', () => {
    expect(countWords('one -- two\n\n---\n\nthree - four')).toBe(4)
  })

  it('counts nothing in an empty note or one of marks only', () => {
    expect(countWords('')).toBe(0)
    expect(countWords('# \n---\n> ')).toBe(0)
  })

  it('counts words in any script', () => {
    expect(countWords('Привет мир γειά')).toBe(3)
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
