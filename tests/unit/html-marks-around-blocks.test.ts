/**
 * A mark around blocks, taken from HTML by the clipper or an import (PROGRESS.md decision 403). A page may put its
 * bold or italics around whole paragraphs, a list or a table, as an editor's note in italics, and the mark's words
 * were read with their tags stripped, so its paragraphs ran together, `**OneTwo**`, and a list or a table it held
 * was lost. A link around blocks already went into each (decision 399).
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { htmlToMarkdown } from '../../src/main/html-markdown'

describe('a mark around blocks (decision 403)', () => {
  it('goes into each paragraph', () => {
    expect(htmlToMarkdown('<em><p>Editor’s note.</p><p>Read on.</p></em>')).toBe('*Editor’s note.*\n\n*Read on.*')
  })

  it('goes into each item of a list, which stays a list', () => {
    expect(htmlToMarkdown('<strong><ul><li>a</li><li>b</li></ul></strong>')).toBe('- **a**\n- **b**')
  })

  it('goes in with the marks inside it', () => {
    expect(htmlToMarkdown('<b><i><p>x</p><p>y</p></i></b>')).toBe('***x***\n\n***y***')
  })

  it('goes into each cell of a table, as a link around one does', () => {
    const table = '<table><tr><td>a</td><td>b</td></tr></table>'
    expect(htmlToMarkdown(`<b>${table}</b>`)).toBe('| **a** | **b** |\n| --- | --- |')
    expect(htmlToMarkdown(`<a href="/t">${table}</a>`)).toBe('| [a](/t) | [b](/t) |\n| --- | --- |')
  })

  it('leaves a mark within one block as it was', () => {
    expect(htmlToMarkdown('<p><b>x</b> and <i>y</i></p>')).toBe('**x** and *y*')
  })
})

describe('a mark around blocks, for any words (decision 403)', () => {
  it('goes into each paragraph', () => {
    const words = fc.stringMatching(/^[a-z]{1,8}( [a-z]{1,8}){0,2}$/)
    fc.assert(
      fc.property(words, words, (first, second) => {
        expect(htmlToMarkdown(`<b><p>${first}</p><p>${second}</p></b>`)).toBe(`**${first}**\n\n**${second}**`)
      })
    )
  })
})
