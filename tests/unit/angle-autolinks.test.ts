/**
 * An address in angle brackets exports as the editor draws it (PROGRESS.md decision 332). CommonMark calls
 * `<https://example.com>` an autolink, and the editor hides its brackets and links the address. The exported page
 * printed the brackets and linked nothing, since a bare address was only looked for after a space or a bracket.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { markdownToHtml } from '../../src/shared/markdown-html'

const page = (markdown: string): string => markdownToHtml(markdown).html

describe('an address in angle brackets (decision 332)', () => {
  it('is a link without its brackets', () => {
    expect(page('see <https://example.com> now\n')).toBe(
      '<p>see <a href="https://example.com">https://example.com</a> now</p>'
    )
  })

  it('keeps every part of its query', () => {
    expect(page('<https://a.org/?x=1&y=2>\n')).toBe(
      '<p><a href="https://a.org/?x=1&amp;y=2">https://a.org/?x=1&amp;y=2</a></p>'
    )
  })

  it('leaves the sentence’s full stop out of the link, as the editor does', () => {
    expect(page('<https://a.org/end.>\n')).toBe('<p><a href="https://a.org/end">https://a.org/end</a>.</p>')
  })

  it('of an email or another scheme, is the address as typed without its brackets, as the editor shows it', () => {
    expect(page('mail <me@example.com> or <mailto:me@example.com> here\n')).toBe(
      '<p>mail me@example.com or mailto:me@example.com here</p>'
    )
  })

  it('is no link with only a scheme in it', () => {
    expect(page('<https://>\n')).toBe('<p>https://</p>')
  })
})

describe('angle brackets that hold no address (decision 332)', () => {
  it('print as typed: a tag, a space inside, a scheme of one letter', () => {
    expect(page('a <b> c <https://x y> d <c:x>\n')).toBe('<p>a &lt;b&gt; c &lt;https://x y&gt; d &lt;c:x&gt;</p>')
  })

  it('stay a link’s address when the link is written with them', () => {
    expect(page('[site](<https://example.com>)\n')).toBe('<p><a href="https://example.com">site</a></p>')
  })

  it('stay as typed in code', () => {
    expect(page('`<https://example.com>`\n')).toBe('<p><code>&lt;https://example.com&gt;</code></p>')
  })
})

describe('an address in angle brackets, for any path (decision 332)', () => {
  it('is a link to the whole address', () => {
    const part = fc.stringMatching(/^[a-z0-9]{1,8}$/)
    fc.assert(
      fc.property(fc.array(part, { minLength: 1, maxLength: 4 }), (parts) => {
        const url = `https://example.org/${parts.join('/')}`
        expect(page(`<${url}>\n`)).toBe(`<p><a href="${url}">${url}</a></p>`)
      })
    )
  })
})
