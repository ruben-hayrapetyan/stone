/**
 * The part of a page the bookmarklet clips when nothing is selected (PROGRESS.md decision 402). It took the page's
 * first `<article>`, and a news site that lists its most-read stories above the one being read, each an `<article>`
 * of its own, gave a clip of a headline from that list. The bookmarklet is run here against a page of fakes, as a
 * browser runs it.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { bookmarkletSource } from '../../src/main/clipper'

interface Part {
  innerHTML: string
  textContent: string
}

const part = (text: string): Part => ({ innerHTML: `<p>${text}</p>`, textContent: text })

/** A page holding these articles, and this `<main>` if any, with nothing selected. */
function page(articles: string[], main?: string): object {
  const parts = articles.map(part)
  return {
    title: 'Page',
    body: part('The whole page'),
    querySelector: (selector: string) =>
      selector === 'article' ? (parts[0] ?? null) : selector === 'main' && main ? part(main) : null,
    querySelectorAll: (selector: string) => (selector === 'article' ? parts : [])
  }
}

/** The HTML the bookmarklet posts from the page. */
function clipped(document: object): string {
  const script = decodeURIComponent(bookmarkletSource(1, 'token').slice('javascript:'.length))
  let posted = ''
  const fetch = (_address: string, request: { body: string }): Promise<unknown> => {
    posted = (JSON.parse(request.body) as { html: string }).html
    return Promise.resolve({ json: () => ({ ok: true }) })
  }
  const window = { getSelection: () => null }
  new Function('window', 'document', 'location', 'fetch', 'alert', script)(window, document, {}, fetch, () => {})
  return posted
}

describe('the part of a page the bookmarklet clips (decision 402)', () => {
  it('is the longest of its articles, not the first', () => {
    const story = 'The story being read, which runs on far longer than any headline in the list above it.'
    expect(clipped(page(['Most read: a headline', story, 'Another headline']))).toBe(`<p>${story}</p>`)
  })

  it('is the page’s main part where it has no article, else its body', () => {
    expect(clipped(page([], 'The main part'))).toBe('<p>The main part</p>')
    expect(clipped(page([]))).toBe('<p>The whole page</p>')
  })
})

describe('the part of a page the bookmarklet clips, for any articles (decision 402)', () => {
  it('is the longest', () => {
    const text = fc.stringMatching(/^[a-z ]{1,40}$/)
    fc.assert(
      fc.property(fc.array(text, { minLength: 1, maxLength: 5 }), (articles) => {
        const longest = articles.reduce((best, next) => (next.length > best.length ? next : best))
        expect(clipped(page(articles))).toBe(`<p>${longest}</p>`)
      })
    )
  })
})
