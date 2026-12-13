/**
 * A list with blank lines between its items, printed or exported as HTML (PROGRESS.md decision 373). A blank line
 * closed every open list, so a numbered list written loose came out as one list per item, an item nested under a
 * blank line came out at the top, and an item's second paragraph came out after the list.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { markdownToHtml } from '../../src/shared/markdown-html'

const body = (markdown: string): string => markdownToHtml(markdown).html.replace(/\n/g, '')

describe('a list with blank lines in it, printed (decision 373)', () => {
  it('stays one list', () => {
    expect(body('1. one\n\n2. two\n\n\n3. three')).toBe('<ol start="1"><li>one</li><li>two</li><li>three</li></ol>')
  })

  it('nests an item under the one above it', () => {
    expect(body('- a\n\n  - b\n\n- c')).toBe('<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>')
  })

  it('keeps an item’s next paragraph in the item, lines that follow it too', () => {
    expect(body('- a\n  same line\n\n  more of a\n  and this\nlazy\n- b')).toBe(
      '<ul><li>a same line<p>more of a and this lazy</p></li><li>b</li></ul>'
    )
  })

  it('joins a line written right under an item to it, indented or not', () => {
    expect(body('- a\nlazy\n- b\n    deep')).toBe('<ul><li>a lazy</li><li>b deep</li></ul>')
  })

  it('ends at text that is neither an item nor indented under one', () => {
    expect(body('- a\n\nAfter.\n\n- b')).toBe('<ul><li>a</li></ul><p>After.</p><ul><li>b</li></ul>')
    expect(body('- a\n\n# Next')).toBe('<ul><li>a</li></ul><h1 id="next">Next</h1>')
  })

  it('leaves an indented line with no list above it a paragraph', () => {
    expect(body('Text.\n\n  indented')).toBe('<p>Text.</p><p>indented</p>')
  })
})

describe('a list with blank lines in it, printed, for any items (decision 373)', () => {
  const gap = fc.constantFrom('\n', '\n\n', '\n\n\n')
  const items = fc.array(fc.tuple(fc.stringMatching(/^[a-z]{1,6}$/), gap), { minLength: 1, maxLength: 6 })

  it('is one list holding every item in order', () => {
    fc.assert(
      fc.property(items, fc.constantFrom('-', '*', '1.'), (list, marker) => {
        const markdown = list.map(([word, after]) => `${marker} ${word}${after}`).join('')
        const html = body(markdown)
        expect(html.match(/<[uo]l\b/g)).toHaveLength(1)
        expect([...html.matchAll(/<li>([a-z]+)<\/li>/g)].map((m) => m[1])).toEqual(list.map(([word]) => word))
      })
    )
  })
})
