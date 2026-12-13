/**
 * A quotation written with `<q>` (PROGRESS.md decision 413). A browser draws a `<q>`'s quote marks, which its HTML
 * doesn't hold, and the tag was dropped with the others, so "She said “go now”" came in as "She said go now", what
 * was quoted no longer told apart from the words around it. It now comes in with the marks an English page shows:
 * double ones, and single ones for a quotation within it.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { htmlToMarkdown } from '../../src/main/html-markdown'

describe('a quotation written with <q> (decision 413)', () => {
  it('comes in between the quote marks a browser draws', () => {
    expect(htmlToMarkdown('<p>She said <q cite="https://x.com">go now</q> and left.</p>')).toBe(
      'She said “go now” and left.'
    )
  })

  it('within another, between single marks, and deeper too', () => {
    const quoted = '<p><Q>He said <q>no, <q>never</q></q> twice</Q></p>'
    expect(htmlToMarkdown(quoted)).toBe('“He said ‘no, ‘never’’ twice”')
  })

  it('keeps its marks around its bold, and around a link', () => {
    expect(htmlToMarkdown('<p><q><b>Stop</b></q> and <q><a href="https://x.com">look</a></q></p>')).toBe(
      '“**Stop**” and “[look](https://x.com)”'
    )
  })

  it('leaves a closing tag with nothing open, and a tag only named like it, as nothing', () => {
    expect(htmlToMarkdown('<p>Done</q>.</p><quote>Kept</quote>')).toBe('Done.\n\nKept')
  })
})

describe('a quotation written with <q>, for any words (decision 413)', () => {
  it('comes in as those words between double marks', () => {
    const words = fc.stringMatching(/^[A-Za-z][A-Za-z ,.]{0,20}[A-Za-z.]$/)
    fc.assert(
      fc.property(words, (said) => {
        expect(htmlToMarkdown(`<p><q>${said}</q></p>`)).toBe(`“${said.replace(/ +/g, ' ')}”`)
      })
    )
  })
})
