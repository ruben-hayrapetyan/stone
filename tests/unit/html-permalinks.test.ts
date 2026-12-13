/**
 * A heading's link to its own place on the page is dropped, its words kept (PROGRESS.md decision 506). Documentation
 * sites put one in each heading, so a clip of Python's docs read `## Title[¶](https://…#title)` and one of MDN
 * `## [Title](https://…#title)`. Other links in headings stay.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { htmlToMarkdown } from '../../src/main/html-markdown'
import { withoutPermalinks } from '../../src/main/html-permalinks'

const sphinx = (id: string, title: string): string =>
  `<section id="${id}">\n<h2>${title}<a class="headerlink" href="#${id}" title="Link to this heading">&para;</a></h2>` +
  '<p>Text.</p></section>'

describe('a heading’s link to its own place (decision 506)', () => {
  it('is dropped when it is only a mark: Python’s docs give the section the heading opens its place', () => {
    expect(htmlToMarkdown(sphinx('tuples', '5.3. Tuples'))).toBe('## 5.3. Tuples\n\nText.')
  })

  it('keeps its words when the heading’s words are the link, as MDN writes them', () => {
    expect(htmlToMarkdown('<h2 id="syntax"><a href="#syntax">Syntax</a></h2><p>Text.</p>')).toBe('## Syntax\n\nText.')
  })

  it('is dropped where the heading’s place is named inside it or by an anchor just before it', () => {
    expect(htmlToMarkdown('<h3><a id="setup" href="#setup">#</a> Setup</h3>')).toBe('### Setup')
    expect(htmlToMarkdown('<h2 id="intro">Intro<a href="#intro" class="hash-link">&#8203;</a></h2>')).toBe('## Intro')
    expect(htmlToMarkdown('<a name="old"></a><h2>Old<a href="#old">¶</a></h2>')).toBe('## Old')
    expect(htmlToMarkdown('<h2 id="caf%C3%A9">Café<a href="#caf%C3%A9">¶</a></h2>')).toBe('## Café')
    expect(htmlToMarkdown('<h2 id="café">Café<a href="#caf%C3%A9">¶</a></h2>')).toBe('## Café')
    expect(htmlToMarkdown('<h2 id="100%">All of it<a href="#100%">¶</a></h2>')).toBe('## All of it')
  })

  it('is the only link dropped: one to another place, or another page, stays, and so does a paragraph’s', () => {
    expect(htmlToMarkdown('<h2 id="a">See <a href="#b">part B</a></h2>')).toBe('## See [part B](#b)')
    expect(htmlToMarkdown('<h2 id="a">a<a href="#a">¶</a></h2>')).toBe('## a')
    expect(htmlToMarkdown('<h2 id="a"><a href="https://x.com/a">X</a></h2>')).toBe('## [X](https://x.com/a)')
    expect(htmlToMarkdown('<h2>Top<a href="#top">¶</a></h2>')).toBe('## Top[¶](#top)')
    expect(htmlToMarkdown('<p id="p1"><a href="#p1">¶</a> Text.</p>')).toBe('[¶](#p1) Text.')
    expect(htmlToMarkdown('<p id="p2">Text.</p><h2>Next<a href="#p2">¶</a></h2>')).toBe('Text.\n\n## Next[¶](#p2)')
  })

  it('leaves a page with no headings as it is', () => {
    expect(withoutPermalinks('<p>No headings.</p>')).toBe('<p>No headings.</p>')
  })
})

describe('a heading’s link to its own place, for any heading (decision 506)', () => {
  it('is dropped, the heading’s words kept', () => {
    const id = fc.stringMatching(/^[a-z][a-z0-9-]{0,12}$/)
    const title = fc.stringMatching(/^[A-Z][a-z]{1,8}( [a-z]{1,8}){0,3}$/)
    fc.assert(
      fc.property(id, title, (place, words) => {
        expect(htmlToMarkdown(sphinx(place, words))).toBe(`## ${words}\n\nText.`)
      })
    )
  })
})
