/**
 * A code block a page lays out beside its line numbers, taken from HTML by the clipper or an import (PROGRESS.md
 * decision 388). Hexo, Pygments and Jekyll's Rouge set a numbered block as a table of two cells, the numbers in one
 * `<pre>` and the code in the other, and the numbers came in as a code block of their own.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { htmlToMarkdown } from '../../src/main/html-markdown'

const numbered = (numbers: string, code: string): string =>
  `<table><tr><td class="gutter"><pre>${numbers}</pre></td><td class="code"><pre>${code}</pre></td></tr></table>`

describe('a code block beside its line numbers (decision 388)', () => {
  it('comes in as the code alone', () => {
    expect(htmlToMarkdown(numbered('1\n2', 'a()\nb()'))).toBe('```\na()\nb()\n```')
  })

  it('reads numbers written as lines and the code’s own language', () => {
    const hexo = numbered('<span class="line">1</span><br><span class="line">2</span>', 'a()<br>b()')
    // The figure's language, read since decision 389.
    expect(htmlToMarkdown(`<figure class="highlight js">${hexo}</figure>`)).toBe('```js\na()\nb()\n```')
    const rouge =
      '<table class="rouge-table"><tbody><tr><td class="gutter gl"><pre class="lineno">7\n8\n</pre></td>' +
      '<td class="code"><pre class="language-ruby">puts 1\nputs 2\n</pre></td></tr></tbody></table>'
    expect(htmlToMarkdown(rouge)).toBe('```ruby\nputs 1\nputs 2\n```')
  })

  it('leaves numbers that do not count the code’s lines, and a third cell, as they are', () => {
    expect(htmlToMarkdown(numbered('1\n3', 'a()\nb()'))).toBe('```\n1\n3\n```\n\n```\na()\nb()\n```')
    expect(htmlToMarkdown(numbered('1\n2\n3', 'a()\nb()'))).toBe('```\n1\n2\n3\n```\n\n```\na()\nb()\n```')
    const three = '<table><tr><td><pre>1</pre></td><td><pre>a</pre></td><td><pre>b</pre></td></tr></table>'
    expect(htmlToMarkdown(three)).toBe('```\n1\n```\n\n```\na\n```\n\n```\nb\n```')
  })
})

describe('a code block beside its line numbers, for any start and length (decision 388)', () => {
  it('comes in as the code alone', () => {
    const lines = fc.array(fc.stringMatching(/^[a-z]{1,6}$/), { minLength: 1, maxLength: 6 })
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 500 }), lines, (start, code) => {
        const numbers = code.map((_line, index) => start + index).join('\n')
        expect(htmlToMarkdown(numbered(numbers, code.join('\n')))).toBe(`\`\`\`\n${code.join('\n')}\n\`\`\``)
      })
    )
  })
})
