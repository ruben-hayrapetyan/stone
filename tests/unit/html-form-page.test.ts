/**
 * A page wrapped in a form, taken from HTML by the clipper or an import (PROGRESS.md decision 394). ASP.NET's
 * older pages wrap the whole body in one `<form>`, and such a page has seldom an `<article>` or `<main>` for the
 * clipper to take instead, so the clipper takes the body. A form was dropped with all it held, as a search box or a
 * signup is, and the clip came in empty.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { htmlToMarkdown } from '../../src/main/html-markdown'

describe('a page wrapped in a form (decision 394)', () => {
  it('comes in', () => {
    const page = '<form id="aspnetForm" action="./"><div><h1>Council tax</h1><p>Pay by the 1st.</p></div></form>'
    expect(htmlToMarkdown(page)).toBe('# Council tax\n\nPay by the 1st.')
    expect(htmlToMarkdown('<form><main><p>Body</p></main></form>')).toBe('Body')
    expect(htmlToMarkdown('<form><article><p>Body</p></article></form>')).toBe('Body')
  })

  it('still leaves out what it hides', () => {
    const page = '<form><h1>T</h1><input type="hidden" value="x"><div hidden>gone</div><p>Body</p></form>'
    expect(htmlToMarkdown(page)).toBe('# T\n\nBody')
  })

  it('is told from a search box or a signup, which still go', () => {
    const signup = '<p>Text</p><form><h3>News</h3><label>Email</label><input><button>Subscribe</button></form>'
    expect(htmlToMarkdown(signup)).toBe('Text')
  })
})

describe('a page wrapped in a form, for any words (decision 394)', () => {
  it('comes in', () => {
    const word = fc.stringMatching(/^[a-z]{1,8}$/)
    fc.assert(
      fc.property(word, word, (title, body) => {
        expect(htmlToMarkdown(`<form><h1>${title}</h1><p>${body}</p></form>`)).toBe(`# ${title}\n\n${body}`)
      })
    )
  })
})
