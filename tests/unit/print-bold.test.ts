/**
 * Bold, printed or exported as HTML, as the editor draws it (PROGRESS.md decision 378). Bold took no star inside it,
 * so `**bold *it* bold**` printed its stars round the italics, and bold written with underscores, `__bold__`, which
 * the editor draws bold, printed as typed.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { markdownToHtml } from '../../src/shared/markdown-html'

const body = (markdown: string): string => markdownToHtml(markdown).html.replace(/\n/g, '')

describe('bold, printed (decision 378)', () => {
  it('holds italics', () => {
    expect(body('**bold *it* bold** and **_this_ too**')).toBe(
      '<p><strong>bold <em>it</em> bold</strong> and <strong><em>this</em> too</strong></p>'
    )
    expect(body('***both*** and *it **bold** it*')).toBe(
      '<p><strong><em>both</em></strong> and <em>it <strong>bold</strong> it</em></p>'
    )
  })

  it('is written with underscores too, around whole words', () => {
    expect(body('__bold__, __bold _it___ and snake__case__name')).toBe(
      '<p><strong>bold</strong>, <strong>bold <em>it</em></strong> and snake__case__name</p>'
    )
  })

  it('needs its marks to hug the words, as the editor reads them', () => {
    expect(body('**a * b** and ** a** and __ b__')).toBe('<p>**a * b** and ** a** and __ b__</p>')
  })
})

describe('bold, printed, for any words (decision 378)', () => {
  const word = fc.stringMatching(/^[a-z]{1,6}$/)

  it('holds italics written either way', () => {
    fc.assert(
      fc.property(word, word, word, fc.constantFrom('**', '__'), fc.constantFrom('*', '_'), (a, b, c, bold, it) => {
        const html = body(`${bold}${a} ${it}${b}${it} ${c}${bold}`)
        expect(html).toBe(`<p><strong>${a} <em>${b}</em> ${c}</strong></p>`)
      })
    )
  })
})
