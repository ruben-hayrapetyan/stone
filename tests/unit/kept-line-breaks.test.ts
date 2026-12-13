/**
 * A canvas text card keeps the lines it was typed on, as Obsidian's canvas does (PROGRESS.md decision 510). Drawn as
 * markdown, "Just words, on two" and "lines." ran together, as CommonMark joins a paragraph's lines; print and export
 * still join them.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { markdownToHtml } from '../../src/shared/markdown-html'

const kept = (markdown: string): string => markdownToHtml(markdown, { keepLineBreaks: true }).html

describe('a paragraph’s lines, kept (decision 510)', () => {
  it('break where they were typed', () => {
    expect(kept('Just words, on two\nlines.')).toBe('<p>Just words, on two<br />\nlines.</p>')
    expect(kept('one\ntwo\nthree')).toBe('<p>one<br />\ntwo<br />\nthree</p>')
  })

  it('break once where a line already ends in a break, spaces or a backslash', () => {
    expect(kept('a  \nb')).toBe('<p>a<br />\nb</p>')
    expect(kept('a\\\nb')).toBe('<p>a<br />\nb</p>')
    expect(kept('a \nb')).toBe('<p>a<br />\nb</p>')
    expect(kept('a\\\\\nb')).toBe('<p>a\\<br />\nb</p>')
  })

  it('break inside emphasis and in a quote, but not at a paragraph’s end', () => {
    expect(kept('**bold\nstill**')).toBe('<p><strong>bold<br />\nstill</strong></p>')
    expect(kept('> a\n> b')).toBe('<blockquote><p>a<br />\nb</p></blockquote>')
    expect(kept('a\n\nb')).toBe('<p>a</p>\n<p>b</p>')
  })

  it('run together in print and export, which do not keep them', () => {
    expect(markdownToHtml('a\nb').html).toBe('<p>a b</p>')
  })
})

describe('a paragraph’s lines kept, for any words (decision 510)', () => {
  const line = fc.stringMatching(/^[a-z][a-z ]{0,8}[a-z]$/)

  it('each come out whole, one break between each two', () => {
    fc.assert(
      fc.property(fc.array(line, { minLength: 1, maxLength: 6 }), (lines) => {
        expect(kept(lines.join('\n'))).toBe(`<p>${lines.join('<br />\n')}</p>`)
      })
    )
  })
})
