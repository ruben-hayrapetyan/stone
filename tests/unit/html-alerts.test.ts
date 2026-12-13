/**
 * GitHub's alerts, taken from HTML by the clipper (PROGRESS.md decision 390). A README's `> [!NOTE]` reaches the
 * clipper as a `<div class="markdown-alert">` whose first paragraph is the kind's name, and it came in as that name
 * and a paragraph, its box and kind lost. Stone draws the same `> [!note]` as a callout.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { htmlToMarkdown } from '../../src/main/html-markdown'

const ICON = '<svg class="octicon" viewBox="0 0 16 16" aria-hidden="true"><path d="M0 8a8 8 0 1 1 16 0Z"></path></svg>'
const alert = (kind: string, body: string): string =>
  `<div class="markdown-alert markdown-alert-${kind}" dir="auto"><p class="markdown-alert-title" dir="auto">` +
  `${ICON}${kind.charAt(0).toUpperCase()}${kind.slice(1)}</p>${body}</div>`

describe('a GitHub alert (decision 390)', () => {
  it('comes in as a callout of its kind', () => {
    expect(htmlToMarkdown(alert('note', '<p dir="auto">Useful information.</p>\n'))).toBe(
      '> [!note]\n> Useful information.'
    )
  })

  it('keeps all it holds in the callout', () => {
    expect(htmlToMarkdown(alert('warning', '<p>One</p><ul><li>a</li></ul>'))).toBe('> [!warning]\n> One\n>\n> - a')
    const code = '<div class="highlight highlight-source-shell"><pre>npm i</pre></div>'
    expect(htmlToMarkdown(`${alert('tip', code)}<p>After</p>`)).toBe('> [!tip]\n> ```shell\n> npm i\n> ```\n\nAfter')
  })

  it('is left as it was when it never closes', () => {
    expect(htmlToMarkdown('<div class="markdown-alert markdown-alert-note"><p>Text</p>')).toBe('Text')
  })
})

describe('a GitHub alert, for any kind and words (decision 390)', () => {
  it('comes in as a callout of its kind', () => {
    const kind = fc.constantFrom('note', 'tip', 'important', 'warning', 'caution')
    const word = fc.stringMatching(/^[a-z]{1,8}$/)
    const words = fc.array(word, { minLength: 1, maxLength: 5 }).map((all) => all.join(' '))
    fc.assert(
      fc.property(kind, words, (name, text) => {
        expect(htmlToMarkdown(alert(name, `<p>${text}</p>`))).toBe(`> [!${name}]\n> ${text}`)
      })
    )
  })
})
