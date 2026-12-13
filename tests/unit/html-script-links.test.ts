/**
 * A link that runs the page's script, taken from HTML by the clipper or an import (PROGRESS.md decision 400). A page
 * writes a menu's or a "Show more" button's link as `javascript:void(0)`, which came in as a link to that: one that
 * goes nowhere outside the page, and that Stone could only fail to open.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { htmlToMarkdown } from '../../src/main/html-markdown'

describe('a link that runs the page’s script (decision 400)', () => {
  it('comes in as its words', () => {
    const html = '<p><a href="javascript:void(0)">Menu</a> and <a href=" JavaScript:show(1)"><b>more</b></a></p>'
    expect(htmlToMarkdown(html)).toBe('Menu and **more**')
  })

  it('is told from a page whose address only names script', () => {
    expect(htmlToMarkdown('<a href="https://ex.com/javascript:intro">Guide</a>')).toBe(
      '[Guide](https://ex.com/javascript:intro)'
    )
  })
})

describe('a link that runs the page’s script, for any words (decision 400)', () => {
  it('comes in as its words', () => {
    const words = fc.stringMatching(/^[a-z]{1,8}( [a-z]{1,8}){0,2}$/)
    fc.assert(
      fc.property(words, (text) => {
        expect(htmlToMarkdown(`<p><a href="javascript:void(0)">${text}</a></p>`)).toBe(text)
      })
    )
  })
})
