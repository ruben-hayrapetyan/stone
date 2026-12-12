/**
 * A line that ends in two spaces or a backslash breaks there in the exported page, as CommonMark and GitHub have it
 * (PROGRESS.md decision 303). The page ran such lines together, "Line one Line two", and printed the backslash.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { markdownToHtml } from '../../src/shared/markdown-html'

const html = (markdown: string): string => markdownToHtml(markdown).html

describe('a hard line break in the export (decision 303)', () => {
  it('is two spaces or a backslash at a line’s end', () => {
    expect(html('Line one  \nLine two')).toBe('<p>Line one<br />\nLine two</p>')
    expect(html('Line one\\\nLine two')).toBe('<p>Line one<br />\nLine two</p>')
    expect(html('> Quoted  \n> on')).toBe('<blockquote><p>Quoted<br />\non</p></blockquote>')
  })

  it('may fall inside emphasis', () => {
    expect(html('**bold  \nstill**')).toBe('<p><strong>bold<br />\nstill</strong></p>')
  })

  it('is not one space, an escaped backslash, or the end of a paragraph', () => {
    expect(html('One space \nnext')).toBe('<p>One space next</p>')
    expect(html('Escaped\\\\\nnext')).toBe('<p>Escaped\\ next</p>')
    expect(html('Last line  \n\nNext.')).toBe('<p>Last line</p>\n<p>Next.</p>')
    expect(html('Last line\\')).toBe('<p>Last line\\</p>')
  })
})

describe('a hard line break, for any words (decision 303)', () => {
  const words = fc.stringMatching(/^[a-z][a-z ]{0,8}[a-z]$/)

  it('breaks the line between them and keeps both', () => {
    fc.assert(
      fc.property(words, words, fc.constantFrom('  ', '   ', '\\'), (first, second, end) => {
        expect(html(`${first}${end}\n${second}`)).toBe(`<p>${first}<br />\n${second}</p>`)
      })
    )
  })
})
