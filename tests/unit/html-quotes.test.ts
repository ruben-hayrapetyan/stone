/**
 * A quote inside a quote, in HTML taken in by the clipper or an import (PROGRESS.md decision 383). A forum reply or
 * a mail quotes the message it answers so; the outer quote ended at the inner one's end, so the inner came in
 * quoted once and the reply's own words after it came in as plain text.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { htmlToMarkdown } from '../../src/main/html-markdown'

describe('a quote inside a quote, taken from HTML (decision 383)', () => {
  it('comes in nested, with the outer quote’s words after it still quoted', () => {
    const html =
      '<blockquote><p>Bob wrote:</p><blockquote><p>Is it done?</p></blockquote><p>Yes.</p></blockquote><p>Thanks.</p>'
    expect(htmlToMarkdown(html)).toBe('> Bob wrote:\n>\n> > Is it done?\n>\n> Yes.\n\nThanks.')
  })

  it('leaves quotes side by side apart', () => {
    expect(htmlToMarkdown('<blockquote>a</blockquote><blockquote>b</blockquote>')).toBe('> a\n\n> b')
  })
})

describe('a quote inside a quote, taken from HTML, for any depth (decision 383)', () => {
  it('is quoted once for each quote around it', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 6 }), fc.stringMatching(/^[a-z]{1,8}$/), (depth, word) => {
        const html = `${'<blockquote>'.repeat(depth)}<p>${word}</p>${'</blockquote>'.repeat(depth)}`
        expect(htmlToMarkdown(html)).toBe(`${'> '.repeat(depth)}${word}`)
      })
    )
  })
})
