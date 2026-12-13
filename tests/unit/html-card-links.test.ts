/**
 * A link around blocks, taken from HTML by the clipper or an import (PROGRESS.md decision 399). A blog's or a news
 * site's list of posts makes each post a card, one link around its title and summary, and the link's words were
 * read with their tags stripped, so the card came in as one link whose title ran into its summary,
 * `[TitleSummary](…)`, the title no longer a heading.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { htmlToMarkdown } from '../../src/main/html-markdown'

describe('a link around blocks (decision 399)', () => {
  it('goes into each block, which stays as it was', () => {
    const card = '<a href="https://ex.com/post"><h3>Title</h3><p>Summary of it.</p></a>'
    expect(htmlToMarkdown(card)).toBe('### [Title](https://ex.com/post)\n\n[Summary of it.](https://ex.com/post)')
  })

  it('takes the words beside the blocks with them, and marks within them', () => {
    const card = '<a href="/p"><img src="/c.png"><div><b>New</b> post</div> more</a>'
    expect(htmlToMarkdown(card)).toBe('[![](/c.png)](/p)\n\n[**New** post](/p)\n\n[more](/p)')
  })

  it('leaves a link within one block as it was', () => {
    expect(htmlToMarkdown('<p>See <a href="/p">the <b>post</b></a>.</p>')).toBe('See [the **post**](/p).')
  })
})

describe('a link around blocks, for any words (decision 399)', () => {
  it('goes into each block', () => {
    const words = fc.stringMatching(/^[a-z]{1,8}( [a-z]{1,8}){0,2}$/)
    fc.assert(
      fc.property(words, words, (title, summary) => {
        const card = `<a href="/p"><h2>${title}</h2><p>${summary}</p></a>`
        expect(htmlToMarkdown(card)).toBe(`## [${title}](/p)\n\n[${summary}](/p)`)
      })
    )
  })
})
