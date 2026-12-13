/**
 * A callout in Notion's HTML export (PROGRESS.md decision 396). Notion writes one as a `<figure class="callout">`
 * holding its icon and its words, which came in as the icon on a line of its own and a paragraph, the box lost. The
 * same callout in Notion's markdown export comes in as a callout (decision 355).
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { htmlToMarkdown } from '../../src/main/html-markdown'

const callout = (icon: string, body: string): string =>
  '<figure class="block-color-gray_background callout" style="white-space:pre-wrap;display:flex" id="c1">' +
  `<div style="font-size:1.5em">${icon}</div><div style="width:100%">${body}</div></figure>`

describe('a callout in Notion’s HTML export (decision 396)', () => {
  it('comes in as a callout, its icon before its words, as from Notion’s markdown', () => {
    const html = callout('<span class="icon">💡</span>', '<p id="p1">Remember the milk.</p>')
    expect(htmlToMarkdown(`<p>Before.</p>${html}<p>After.</p>`)).toBe(
      'Before.\n\n> [!note]\n> 💡 Remember the milk.\n\nAfter.'
    )
  })

  it('keeps all it holds, and comes in without an icon it does not have', () => {
    const html = callout('', '<p>One</p><ul><li>a</li></ul>')
    expect(htmlToMarkdown(html)).toBe('> [!note]\n> One\n>\n> - a')
  })

  it('leaves a figure that is no callout as it was', () => {
    expect(htmlToMarkdown('<figure class="image"><div>x</div><div>y</div></figure>')).toBe('x\n\ny')
  })
})

describe('a callout in Notion’s HTML export, for any words (decision 396)', () => {
  it('comes in as a callout', () => {
    const word = fc.stringMatching(/^[a-z]{1,8}$/)
    const words = fc.array(word, { minLength: 1, maxLength: 4 }).map((all) => all.join(' '))
    fc.assert(
      fc.property(words, (text) => {
        const html = callout('<span class="icon">💡</span>', `<p>${text}</p>`)
        expect(htmlToMarkdown(html)).toBe(`> [!note]\n> 💡 ${text}`)
      })
    )
  })
})
