import { describe, expect, it } from 'vitest'
import { markdownToHtml } from '../../src/shared/markdown-html'

/**
 * The exporter's markdown to HTML, for print and HTML export (PROGRESS.md decision 231). It escaped a link's address,
 * a wikilink's label and an inline picture's path twice, so `&` reached the page as `&amp;`; it lost a code span
 * written with two backticks, read `2 * 3 * 4` as emphasis, labelled `[[#Heading]]` " › Heading", and printed an
 * inline footnote holding code as "undefined".
 */

const body = (markdown: string): string => markdownToHtml(markdown).html.replace(/\n/g, '')

describe('inline markup, escaped once', () => {
  it('keeps an ampersand in a link’s address, a wikilink’s label and a picture’s path', () => {
    expect(body('[x](https://a.com/?a=1&b=2)')).toBe('<p><a href="https://a.com/?a=1&amp;b=2">x</a></p>')
    expect(body('[[Note|Tom & Jerry]]')).toBe('<p><span class="wikilink">Tom &amp; Jerry</span></p>')
    expect(body('see ![pic & more](a&b.png) here')).toBe('<p>see <img alt="pic &amp; more" src="a&amp;b.png" /> here</p>')
    expect(body('see ![[a&b.png|Tom & Jerry]] here')).toBe('<p>see <img alt="Tom &amp; Jerry" src="a&amp;b.png" /> here</p>')
  })

  it('labels a link to a heading in the same note with the heading', () => {
    expect(body('[[#Heading]] and [[Note#Part]]')).toBe('<p><span class="wikilink">Heading</span> and <span class="wikilink">Note › Part</span></p>')
  })
})

describe('code spans', () => {
  it('closes a span on as many backticks as opened it, and drops one space of padding', () => {
    expect(body('``a ` b`` and `c`')).toBe('<p><code>a ` b</code> and <code>c</code></p>')
    expect(body('`` `x` ``')).toBe('<p><code>`x`</code></p>')
    expect(body('`  `')).toBe('<p><code>  </code></p>')
  })
})

describe('emphasis', () => {
  it('reads stars and underscores as emphasis only when they hug the words', () => {
    expect(body('**bold**, *em*, _u_ and a*b*c')).toBe('<p><strong>bold</strong>, <em>em</em>, <em>u</em> and a<em>b</em>c</p>')
    expect(body('2 * 3 * 4, ** x ** and _ y _')).toBe('<p>2 * 3 * 4, ** x ** and _ y _</p>')
  })
})

describe('inline footnotes', () => {
  it('keeps a note’s code and ampersands for the foot of the document', () => {
    expect(markdownToHtml('Text^[see `x` & y] end').html).toContain('<li class="md-note" id="fn-1">see <code>x</code> &amp; y <a')
  })
})
