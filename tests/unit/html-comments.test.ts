/**
 * An HTML comment is hidden in the export, as every reader of markdown hides it (PROGRESS.md decision 302). The
 * exported page printed `<!-- a note to self -->` as text, and a comment over several lines with a link in it as a
 * paragraph with the link drawn. The excerpt already left comments out.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { markdownToHtml } from '../../src/shared/markdown-html'
import { withoutHtmlComments } from '../../src/shared/visible-text'

const html = (markdown: string): string => markdownToHtml(markdown).html

describe('an HTML comment in the export (decision 302)', () => {
  it('is hidden within a line', () => {
    expect(html('A <!-- hidden --> b.')).toBe('<p>A  b.</p>')
  })

  it('is hidden over several lines, with the links and tags in it', () => {
    expect(html('Before.\n\n<!--\n[[Secret]] #secret\n-->\n\nAfter.')).toBe('<p>Before.</p>\n<p>After.</p>')
  })

  it('runs to the end when nothing closes it, as in the excerpt', () => {
    expect(html('Kept.\n\n<!-- never closed\n\nGone.')).toBe('<p>Kept.</p>')
  })

  it('is code inside a code span or a code block', () => {
    const page = html('Write `<!-- kept -->` here.\n\n```html\n<!-- also kept -->\n```')
    expect(page).toContain('<code>&lt;!-- kept --&gt;</code>')
    expect(page).toContain('&lt;!-- also kept --&gt;')
  })
})

describe('withoutHtmlComments (decision 302)', () => {
  it('takes comments out of prose lines, and blanks a line that held nothing else', () => {
    expect(withoutHtmlComments(['a <!-- b --> c <!-- d', 'e', 'f --> g', '<!-- h -->', '', '  '])).toEqual([
      'a  c ',
      '',
      ' g',
      '',
      '',
      '  '
    ])
  })
})

describe('an HTML comment, for any words around it (decision 302)', () => {
  const words = fc.stringMatching(/^[a-z][a-z ]{0,8}[a-z]$/)

  it('leaves the page as if it were never written', () => {
    fc.assert(
      fc.property(words, words, words, (before, inside, after) => {
        expect(html(`${before} <!-- ${inside} --> ${after}`)).toBe(html(`${before}  ${after}`))
      })
    )
  })
})
