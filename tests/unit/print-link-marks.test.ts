/**
 * Marks around a link or a picture in a printed or exported note (PROGRESS.md decision 393). Print read italics,
 * bold, struck text and highlights after it had written links as HTML, so the marks' rules read the addresses too:
 * italics around a link to a Wikipedia page, whose address holds underscores, printed with its `_`, and a `*` in an
 * address took an `</em>` into the link's `href`, so the link went somewhere else.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { markdownToHtml } from '../../src/shared/markdown-html'

const printed = (markdown: string): string => markdownToHtml(markdown).html
const WIKI = 'https://en.wikipedia.org/wiki/Foo_bar'

describe('marks around a printed link (decision 393)', () => {
  it('are drawn when its address holds underscores', () => {
    expect(printed(`_[Foo](${WIKI})_ after`)).toBe(`<p><em><a href="${WIKI}">Foo</a></em> after</p>`)
    expect(printed(`__[Foo](${WIKI})__ after`)).toBe(`<p><strong><a href="${WIKI}">Foo</a></strong> after</p>`)
  })

  it('leave its address as written', () => {
    expect(printed('*[x](https://y.com/a*b)* after')).toBe('<p><em><a href="https://y.com/a*b">x</a></em> after</p>')
    expect(printed('See ![_draft_](p.png) here')).toBe('<p>See <img alt="_draft_" src="p.png" /> here</p>')
  })

  it('leave an escape in its address as the character', () => {
    expect(printed('_[x](https://y.com/a\\_b)_')).toBe('<p><em><a href="https://y.com/a_b">x</a></em></p>')
  })
})

describe('marks around a printed link, for any address (decision 393)', () => {
  it('are drawn, and the address kept', () => {
    const address = fc.stringMatching(/^[a-z_*~=/-]{1,12}$/)
    fc.assert(
      fc.property(address, (path) => {
        const url = `https://y.com/${path}`
        expect(printed(`_[x](${url})_`)).toBe(`<p><em><a href="${url}">x</a></em></p>`)
      })
    )
  })
})
