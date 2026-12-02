import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { countWords, readingMinutes, statusItems } from '../../src/renderer/src/lib/status-line'

describe('countWords', () => {
  it('counts words, with apostrophes and hyphens inside one', () => {
    expect(countWords("Don't stop the well-known show, 2 times.")).toBe(7)
  })

  it('leaves out the frontmatter and markdown marks', () => {
    expect(countWords('---\ntags: [a, b]\n---\n# Title\n\n- [ ] one **two**\n')).toBe(3)
  })

  it('counts nothing in an empty note or one of marks only', () => {
    expect(countWords('')).toBe(0)
    expect(countWords('# \n---\n> ')).toBe(0)
  })

  it('counts words in any script', () => {
    expect(countWords('Привет мир γειά')).toBe(3)
  })
})

describe('readingMinutes', () => {
  it('rounds up at 230 words a minute, and is 0 for no words', () => {
    expect(readingMinutes(0)).toBe(0)
    expect(readingMinutes(1)).toBe(1)
    expect(readingMinutes(230)).toBe(1)
    expect(readingMinutes(231)).toBe(2)
  })
})

describe('statusItems', () => {
  const base = { line: 3, column: 7, selections: 1, selectedChars: 0, words: 340, vim: false, sessions: [] as string[] }

  it('reads as VS Code’s status bar does', () => {
    expect(statusItems(base)).toEqual(['Ln 3, Col 7', '340 words', '2 min read'])
  })

  it('says how much is selected, and how many cursors there are', () => {
    expect(statusItems({ ...base, selectedChars: 12 })).toContain('(12 selected)')
    expect(statusItems({ ...base, selections: 3, selectedChars: 20 })).toContain('3 selections (20 selected)')
    expect(statusItems({ ...base, selections: 2 })).toEqual(['Ln 3, Col 7', '2 selections', '340 words', '2 min read'])
  })

  it('says one word, and no reading time for an empty note', () => {
    expect(statusItems({ ...base, words: 1 })).toEqual(['Ln 3, Col 7', '1 word', '1 min read'])
    expect(statusItems({ ...base, words: 0 })).toEqual(['Ln 3, Col 7', '0 words'])
  })

  it('names Vim mode and the running code sessions', () => {
    expect(statusItems({ ...base, vim: true, sessions: ['Python', 'Node'] })).toEqual([
      'Ln 3, Col 7', '340 words', '2 min read', 'Vim', 'Python running', 'Node running'
    ])
  })

  it('has no cursor position when no note has the cursor', () => {
    expect(statusItems({ ...base, line: null })).toEqual(['340 words', '2 min read'])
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
})
