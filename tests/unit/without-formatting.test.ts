/**
 * Clear formatting takes off markup and leaves the words (PROGRESS.md decision 243). It took off any pair of `*` or
 * `_`, so "my_var_name" lost its underscores and "2 * 3 * 4" its stars, and it read markup inside code, so
 * "`a*b*c`" came out "abc" and "`%%` and `%%`" as " and ".
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { withoutFormatting } from '../../src/shared/without-formatting'

describe('withoutFormatting', () => {
  it('takes off emphasis, strikes, highlights, tags, colours and asides, leaving the words', () => {
    expect(withoutFormatting('**bold** __strong__ *it* _em_ ~~gone~~ ==lit==')).toBe('bold strong it em gone lit')
    expect(withoutFormatting('<u>u</u> <sup>2</sup> <mark>m</mark> <span style="color: red">c</span> %%aside%%')).toBe(
      'u 2 m c aside'
    )
    expect(withoutFormatting('a<b>(b)</b>c <i>i</i> <s>s</s>')).toBe('a(b)c i s')
  })

  it('reads links as their text', () => {
    expect(withoutFormatting('[[Note|alias]], [[Plain]] and [text](url)')).toBe('alias, Plain and text')
  })

  it('keeps the symbols that are the text’s own, not markup (decision 243)', () => {
    expect(withoutFormatting('my_var_name and 2 * 3 * 4')).toBe('my_var_name and 2 * 3 * 4')
  })

  it('takes the ticks off code and changes nothing inside it (decision 243)', () => {
    expect(withoutFormatting('`a*b*c` and `__init__`')).toBe('a*b*c and __init__')
    expect(withoutFormatting('`%%` and `%%`')).toBe('%% and %%')
    expect(withoutFormatting('**`x`** and `` a `b` c ``')).toBe('x and a `b` c')
  })
})

describe('an underscore inside a word in any alphabet (decision 280)', () => {
  it('is not emphasis', () => {
    expect(withoutFormatting('мой_файл_тест')).toBe('мой_файл_тест')
    expect(withoutFormatting('Երևան_2_օր')).toBe('Երևան_2_օր')
  })

  it('leaves emphasis around a word in any alphabet a mark to take off', () => {
    expect(withoutFormatting('очень _важно_ сейчас')).toBe('очень важно сейчас')
  })
})

describe('withoutFormatting, for any text (decision 243)', () => {
  it('leaves words with their own symbols as they are', () => {
    const token = fc.constantFrom('my_var', 'a_b_c', 'x', '2', '*', '->', '3.5', 'snake_case')
    fc.assert(
      fc.property(fc.array(token, { maxLength: 10 }), (tokens) => {
        expect(withoutFormatting(tokens.join(' '))).toBe(tokens.join(' '))
      })
    )
  })

  it('gives back the text of every code span whole', () => {
    const word = fc.constantFrom('alpha', 'beta')
    const code = fc.constantFrom('a*b*c', '__x__', '%%', '~~y~~', '==z==', '[[n]]', '<u>u</u>').map((text) => `\`${text}\``)
    fc.assert(
      fc.property(fc.array(fc.oneof(word, code), { minLength: 1, maxLength: 8 }), (parts) => {
        expect(withoutFormatting(parts.join(' '))).toBe(parts.map((part) => part.replaceAll('`', '')).join(' '))
      })
    )
  })
})
