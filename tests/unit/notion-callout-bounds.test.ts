/**
 * A Notion callout is read within its own figure (PROGRESS.md decision 405). The pattern that read one (decision 396)
 * let its icon run on past the figure's end, so a callout of another shape, its words alone in one `<div>`, joined
 * the page up to the next callout's end into one callout, swallowing what lay between; and a page whose callouts
 * never closed took a time that grew with the cube of their number, over a minute for 3,000, while Stone waited.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { htmlToMarkdown } from '../../src/main/html-markdown'

const withIcon = (words: string): string =>
  '<figure class="callout"><div style="font-size:1.5em"><span class="icon">💡</span></div>' +
  `<div><p>${words}</p></div></figure>`

describe('a Notion callout (decision 405)', () => {
  it('stays within its figure, so the page after it stays as it was', () => {
    const wordsAlone = '<figure class="callout"><div style="width:100%"><p>A</p></div></figure>'
    expect(htmlToMarkdown(`${wordsAlone}<p>Between</p>${withIcon('B')}`)).toBe(
      '> [!note]\n> A\n\nBetween\n\n> [!note]\n> 💡 B'
    )
  })

  it('holds a picture’s figure within its words', () => {
    const picture = '<figure class="image"><img src="p.png"></figure>'
    const callout = `<figure class="callout"><div>💡</div><div><p>See</p>${picture}</div></figure><p>After</p>`
    expect(htmlToMarkdown(callout)).toBe('> [!note]\n> 💡 See\n>\n> ![](p.png)\n\nAfter')
  })

  it('is left as it was when it never closes, or holds no words', () => {
    expect(htmlToMarkdown('<figure class="callout"><div>💡</div><div><p>Open')).toBe('💡\n\nOpen')
    expect(htmlToMarkdown('<figure class="callout"><p>Bare</p></figure>')).toBe('Bare')
  })

  it('is read in time however many a page holds that never close', () => {
    const page = '<figure class="callout"><div>x</div><div>y '.repeat(1600)
    const start = performance.now()
    htmlToMarkdown(page)
    expect(performance.now() - start).toBeLessThan(2000)
  })
})

describe('Notion callouts, for any words (decision 405)', () => {
  it('each stay within their figures', () => {
    const words = fc.stringMatching(/^[a-z]{1,8}$/)
    fc.assert(
      fc.property(fc.array(words, { minLength: 1, maxLength: 4 }), words, (callouts, between) => {
        const page = callouts.map(withIcon).join(`<p>${between}</p>`)
        const expected = callouts.map((text) => `> [!note]\n> 💡 ${text}`).join(`\n\n${between}\n\n`)
        expect(htmlToMarkdown(page)).toBe(expected)
      })
    )
  })
})
