/**
 * Formatting inside formatting, and inside a link's text, taken from HTML (PROGRESS.md decision 372). Each mark was
 * read alone, its inside stripped of tags, so `<b>bold <i>both</i></b>` lost its italics and a link's text its
 * bold; and underline, superscript and subscript, which Stone shows as `<u>`, `<sup>` and `<sub>`, were dropped.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { htmlToMarkdown } from '../../src/main/html-markdown'

describe('formatting inside formatting, taken from HTML (decision 372)', () => {
  it('keeps both', () => {
    expect(htmlToMarkdown('<p><b>bold <i>both</i></b> and <i>it <b>bold</b> end</i></p>')).toBe(
      '**bold *both*** and *it **bold** end*'
    )
    expect(htmlToMarkdown('<p><s><b>gone</b></s> <mark><i>lit</i></mark></p>')).toBe('~~**gone**~~ ==*lit*==')
  })

  it('writes a mark once when it is inside the same mark, and passes over a stray end', () => {
    expect(htmlToMarkdown('<p><strong><b>x</b></strong> <em><i>y</i></em> a</b>b</p>')).toBe('**x** *y* ab')
  })
})

describe('formatting in a link’s text, and a link in formatting, taken from HTML (decision 372)', () => {
  it('keeps both', () => {
    const html = '<p><a href="https://x.com"><b>Bold</b> link</a> and <b><a href="https://y.com">y</a></b></p>'
    expect(htmlToMarkdown(html)).toBe('[**Bold** link](https://x.com) and **[y](https://y.com)**')
  })

  it('reads an anchor with no address as its words', () => {
    expect(htmlToMarkdown('<h2><a name="top"></a><b>Plan</b></h2><p><b><a id="x">Named</a> place</b></p>')).toBe(
      '## Plan\n\n**Named place**'
    )
  })
})

describe('a heading’s formatting taken from HTML (decision 372)', () => {
  it('keeps its italics and links, and no bold around it all', () => {
    const html = '<h2><b>Plan</b></h2><h3>The <i>new</i> <a href="https://x.com">plan</a></h3>' +
      '<h3><b>a</b> or <b>b</b></h3>'
    expect(htmlToMarkdown(html)).toBe('## Plan\n\n### The *new* [plan](https://x.com)\n\n### **a** or **b**')
  })
})

describe('underline, superscript and subscript taken from HTML (decision 372)', () => {
  it('are written as Stone writes them', () => {
    expect(htmlToMarkdown('<p>H<sub>2</sub>O, E=mc<sup>2</sup>, <u>under </u>and <ins>added</ins></p>')).toBe(
      'H<sub>2</sub>O, E=mc<sup>2</sup>, <u>under</u> and <u>added</u>'
    )
    expect(htmlToMarkdown('<p><b><u>both</u></b><sup> </sup></p>')).toBe('**<u>both</u>**')
  })
})

describe('formatting taken from HTML, for any marks around a word (decision 372)', () => {
  const MARKS: Record<string, [string, string]> = {
    b: ['**', '**'],
    i: ['*', '*'],
    s: ['~~', '~~'],
    mark: ['==', '=='],
    u: ['<u>', '</u>'],
    sup: ['<sup>', '</sup>'],
    sub: ['<sub>', '</sub>']
  }
  const stacks = fc.uniqueArray(fc.constantFrom(...Object.keys(MARKS)), { maxLength: 4 })

  it('keeps every one, the innermost first', () => {
    fc.assert(
      fc.property(stacks, fc.stringMatching(/^[a-z]{1,6}$/), (stack, word) => {
        const html = stack.reduce((inner, tag) => `<${tag}>${inner}</${tag}>`, word)
        const markdown = stack.reduce((inner, tag) => `${MARKS[tag][0]}${inner}${MARKS[tag][1]}`, word)
        expect(htmlToMarkdown(`<p>${html}</p>`)).toBe(markdown)
      })
    )
  })
})
