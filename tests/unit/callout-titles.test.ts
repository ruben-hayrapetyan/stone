/**
 * A callout's title reads in the exported page as it does in the note: `> [!info] The **main** point` is bold
 * throughout, with "main" in it (PROGRESS.md decision 307). The title was wrapped in `**` and read again, so marks
 * in it closed that bold early and the page printed `**The main point**` with its stars.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { markdownToHtml } from '../../src/shared/markdown-html'

const html = (markdown: string): string => markdownToHtml(markdown).html

describe('a callout’s title in the export (decision 307)', () => {
  it('holds bold without printing its stars', () => {
    expect(html('> [!info] The **main** point\n> body')).toBe(
      '<div class="callout callout--info"><p><strong>The <strong>main</strong> point</strong></p>\n<p>body</p></div>'
    )
    expect(html('> [!tip] **All bold**')).toBe('<div class="callout callout--tip"><p><strong><strong>All bold</strong></strong></p></div>')
  })

  it('ends in a backslash without losing its bold', () => {
    expect(html('> [!note] Saved under C:\\\n> here')).toBe(
      '<div class="callout callout--info"><p><strong>Saved under C:\\</strong></p>\n<p>here</p></div>'
    )
  })

  it('is its kind’s name when it has none, and a link in it stays a link', () => {
    expect(html('> [!warning]-\n> x')).toBe('<div class="callout callout--warn"><p><strong>Warning</strong></p>\n<p>x</p></div>')
    expect(html('> [!note] See [the plan](https://example.com/plan)')).toBe(
      '<div class="callout callout--info"><p><strong>See <a href="https://example.com/plan">the plan</a></strong></p></div>'
    )
  })
})

describe('a callout’s title, for any words with a bold one (decision 307)', () => {
  const word = fc.stringMatching(/^[a-z]{1,8}$/)

  it('prints no stars', () => {
    fc.assert(
      fc.property(word, word, word, (before, bold, after) => {
        const page = html(`> [!note] ${before} **${bold}** ${after}\n> body`)
        expect(page).toContain(`<strong>${before} <strong>${bold}</strong> ${after}</strong>`)
        expect(page).not.toContain('*')
      })
    )
  })
})
