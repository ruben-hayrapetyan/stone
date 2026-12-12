/**
 * A clipped page's links and pictures point where they did on the page (PROGRESS.md decision 339). The bookmarklet
 * sends the page's HTML as written, `href="/docs/start"`, and the note kept the address as it was, which leads
 * nowhere from a note.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { clipToMarkdown } from '../../src/main/clipper'

const url = 'https://example.org/guide/intro.html?x=1'

describe('a clipped page’s addresses (decision 339)', () => {
  it('are read from the page they came from', () => {
    const html = '<p><a href="/docs/start">Start</a> <a href="next.html">Next</a> <a href="#setup">Setup</a></p>'
    expect(clipToMarkdown({ url, html })).toBe(
      '[Start](https://example.org/docs/start) [Next](https://example.org/guide/next.html) ' +
        '[Setup](https://example.org/guide/intro.html?x=1#setup)'
    )
  })

  it('of a picture too', () => {
    const html = '<img src="../img/a.png" alt="A">'
    expect(clipToMarkdown({ url, html })).toBe('![A](https://example.org/img/a.png)')
  })

  it('stay as written when whole already, or when the page’s own address is no web address', () => {
    const html = '<a href="mailto:me@example.org">Mail</a> <a href="https://other.org/x">Other</a>'
    expect(clipToMarkdown({ url, html })).toBe('[Mail](mailto:me@example.org) [Other](https://other.org/x)')
    expect(clipToMarkdown({ url: 'about:blank', html: '<a href="/x">X</a>' })).toBe('[X](/x)')
    expect(clipToMarkdown({ html: '<a href="/x">X</a>' })).toBe('[X](/x)')
  })

  it('stay as written when they cannot be read as an address', () => {
    expect(clipToMarkdown({ url, html: '<a href="//[x">X</a>' })).toBe('[X](//[x)')
  })

  it('reach another site’s when they start with two slashes', () => {
    const html = '<img src="//cdn.example.net/a.png">'
    expect(clipToMarkdown({ url, html })).toBe('![](https://cdn.example.net/a.png)')
  })

  it('is plain text when the clip has no HTML', () => {
    expect(clipToMarkdown({ url, text: '  Just words.  ' })).toBe('Just words.')
    expect(clipToMarkdown({ url })).toBe('')
  })
})

describe('a clipped page’s addresses, for any path (decision 339)', () => {
  it('lead from the page’s site', () => {
    const part = fc.stringMatching(/^[a-z0-9]{1,8}$/)
    fc.assert(
      fc.property(fc.array(part, { minLength: 1, maxLength: 4 }), (parts) => {
        const path = parts.join('/')
        expect(clipToMarkdown({ url, html: `<a href="/${path}">L</a>` })).toBe(`[L](https://example.org/${path})`)
      })
    )
  })
})
