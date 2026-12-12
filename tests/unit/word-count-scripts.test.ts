/**
 * A note's word count counts each Chinese or Japanese character as a word, as Word and Obsidian count them, and a
 * number such as 1,000 or 3.14 once (PROGRESS.md decision 315). Those scripts put no spaces between words, so a whole
 * paragraph of Chinese counted as one word, and the separators split a number in two.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { countWords } from '../../src/shared/word-count'

describe('a word count in Chinese and Japanese (decision 315)', () => {
  it('counts each character', () => {
    expect(countWords('你好世界')).toBe(4)
    expect(countWords('こんにちは世界。')).toBe(7)
    expect(countWords('カタカナ')).toBe(4)
  })

  it('counts the words of another script among them as words', () => {
    expect(countWords('我爱 Stone 编辑器')).toBe(6)
    expect(countWords('안녕하세요 세계')).toBe(2)
  })
})

describe('a word count with numbers (decision 315)', () => {
  it('counts a number with its separators once', () => {
    expect(countWords('1,000 people and 3.14')).toBe(4)
    expect(countWords('version 1.2.3')).toBe(2)
  })

  it('still splits words at a comma or a full stop', () => {
    expect(countWords('a,b end. 2 apples')).toBe(5)
  })
})

describe('a word count, for any Chinese text and any number (decision 315)', () => {
  it('is the number of characters', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0x4e00, max: 0x9fa5 }), { minLength: 1, maxLength: 30 }), (codes) => {
        expect(countWords(String.fromCodePoint(...codes))).toBe(codes.length)
      })
    )
  })

  it('counts a number written with separators once', () => {
    fc.assert(
      fc.property(fc.double({ min: -1e9, max: 1e9, noNaN: true, noDefaultInfinity: true }), (value) => {
        expect(countWords(`${value.toLocaleString('en-US', { maximumFractionDigits: 3 })} units`)).toBe(2)
      })
    )
  })
})
