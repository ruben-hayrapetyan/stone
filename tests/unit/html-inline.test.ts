/**
 * Formatting inside formatting, and inside a link's text, taken from HTML (PROGRESS.md decision 372). Each mark was
 * read alone, its inside stripped of tags, so `<b>bold <i>both</i></b>` lost its italics and a link's text its
 * bold; and underline, superscript and subscript, which Stone shows as `<u>`, `<sup>` and `<sub>`, were dropped.
 */
import fc from 'fast-check'
import { GFM, parser } from '@lezer/markdown'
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

describe('a mark beside punctuation with no space (third audit, import 14)', () => {
  it('is written as a tag where markdown’s mark could not open or close there', () => {
    expect(htmlToMarkdown('<p>Read the guide<b>(important)</b>first.</p>')).toBe(
      'Read the guide<b>(important)</b>first.'
    )
    expect(htmlToMarkdown('<p>中文<b>「重要」</b>中文</p>')).toBe('中文<b>「重要」</b>中文')
    expect(htmlToMarkdown('<p>Price<b>5 €</b>today.</p>')).toBe('Price<b>5 €</b>today.')
    expect(htmlToMarkdown('<p>a<i>(x)</i>b and c<s>"d"</s>e</p>')).toBe('a<i>(x)</i>b and c<s>"d"</s>e')
  })

  it('keeps markdown’s mark beside a space or punctuation outside, and a highlight, which Stone reads anywhere', () => {
    const html = '<p>Read the guide <b>(important)</b> first, (<b>x</b>) and <b>(y)</b>. a<mark>(z)</mark>b</p>'
    expect(htmlToMarkdown(html)).toBe('Read the guide **(important)** first, (**x**) and **(y)**. a==(z)==b')
  })

  it('reads the marks beside it as markdown does, the outer first, and a mark written as a tag as punctuation', () => {
    expect(htmlToMarkdown('<p>a<b><i>(x)</i></b>b</p>')).toBe('a<b>*(x)*</b>b')
    expect(htmlToMarkdown('<p>x<b>y<i>(z)</i></b>w</p>')).toBe('x<b>y<i>(z)</i></b>w')
    expect(htmlToMarkdown('<p>x <b><i>(z)</i></b>w</p>')).toBe('x <b>*(z)*</b>w')
    expect(htmlToMarkdown('<p><b>a</b><i>b</i> and <i>c</i><i>d</i></p>')).toBe('<b>a</b>*b* and <i>c</i>*d*')
    expect(htmlToMarkdown('<p><s>a</s><s>b</s> a<b><i>b</i></b>c</p>')).toBe('<s>a</s>~~b~~ a***b***c')
  })

  it('takes a heading’s bold around all of it away in either form', () => {
    expect(htmlToMarkdown('<h2>a<b>(b)</b>c</h2><h3><b>(Plan)</b></h3>')).toBe('## a<b>(b)</b>c\n\n### (Plan)')
  })
})

describe('a mark beside punctuation, for any words and marks (third audit, import 14)', () => {
  const editor = parser.configure(GFM)
  const text = fc.string({ unit: fc.constantFrom('a', '中', ' ', '(', ')', '.', '「', '$', '*', '_', '~'), maxLength: 3 })
  const mark = fc.constantFrom('b', 'i', 's')
  const marked = fc
    .tuple(mark, text, fc.option(fc.tuple(mark, text, text)), text)
    .map(([outer, start, inner, end]) => {
      const middle = inner ? `<${inner[0]}>${inner[1]}</${inner[0]}>${inner[2]}` : ''
      return `<${outer}>${start}${middle}${end}</${outer}>`
    })

  const count = (text: string, char: string): number => text.split(char).length - 1

  it('writes every mark as one the editor’s parser reads, and none of the page’s characters as a mark', () => {
    fc.assert(
      fc.property(text, fc.array(fc.tuple(marked, text), { maxLength: 3 }), (first, rest) => {
        const html = `<p>${first}${rest.flat().join('')}</p>`
        const markdown = htmlToMarkdown(html)
        const read = { '*': 0, '~': 0 }
        editor.parse(markdown).iterate({
          enter: ({ name, from, to }) => {
            if (name === 'EmphasisMark') read['*'] += to - from
            if (name === 'StrikethroughMark') read['~'] += to - from
          }
        })
        expect(read).toEqual({
          '*': count(markdown, '*') - count(html, '*'),
          '~': count(markdown, '~') - count(html, '~')
        })
      })
    )
  })
})
