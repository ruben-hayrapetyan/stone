/**
 * A heading in HTML taken in by the clipper or an import (PROGRESS.md decision 384). A picture in it, as a README's
 * logo in its title, or a line break, was set on a line of its own, which ended the heading there; and a heading
 * inside a quote lost its level, read after the quote had stripped its tags.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { htmlToMarkdown } from '../../src/main/html-markdown'

describe('a heading taken from HTML (decision 384)', () => {
  it('stays one heading around a picture or a line break', () => {
    expect(htmlToMarkdown('<h1><img src="logo.png" alt="Logo"> Stone</h1><p>Notes.</p>')).toBe(
      '# ![Logo](logo.png) Stone\n\nNotes.'
    )
    expect(htmlToMarkdown('<h2>One<br>two</h2>')).toBe('## One two')
  })

  it('keeps its level inside a quote', () => {
    expect(htmlToMarkdown('<blockquote><h2>Title</h2><p>Body</p></blockquote>')).toBe('> ## Title\n>\n> Body')
  })
})

describe('a heading taken from HTML, for any words and breaks (decision 384)', () => {
  it('is one line', () => {
    const words = fc.array(fc.stringMatching(/^[a-z]{1,6}$/), { minLength: 1, maxLength: 5 })
    fc.assert(
      fc.property(words, fc.integer({ min: 1, max: 6 }), (lines, level) => {
        const html = `<h${level}>${lines.join('<br>')}</h${level}>`
        expect(htmlToMarkdown(html)).toBe(`${'#'.repeat(level)} ${lines.join(' ')}`)
      })
    )
  })
})
