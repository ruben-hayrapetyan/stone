/**
 * Entities in HTML taken in by the clipper or an import, read as a browser reads them (PROGRESS.md decision 376).
 * Only six names were known, so a saved page's or an Evernote note's `caf&eacute; &mdash; it&rsquo;s` came in as
 * written; an emoji's number was cut to sixteen bits, so `&#128512;` came in as another character; and the numbers
 * Word wrote for its quotes and dashes, `&#146;`, came in as invisible control characters.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { decodeEntities } from '../../src/main/html-entities'
import { htmlToMarkdown } from '../../src/main/html-markdown'

describe('entities in HTML (decision 376)', () => {
  it('are read by the names HTML gives them', () => {
    const html = '<p>caf&eacute; &mdash; &ldquo;so&rdquo; &copy; &hellip; it&rsquo;s &Eacute;&euro;</p>'
    expect(htmlToMarkdown(html)).toBe('café — “so” © … it’s É€')
    expect(decodeEntities('&alpha;&Omega;&sigmaf;&rArr;&le;&hearts;&lang;&OElig;&nbsp;&yuml;')).toBe(
      'αΩς⇒≤♥⟨Œ ÿ'
    )
  })

  it('leave a name HTML does not give, or spelt in other letters, as written', () => {
    expect(decodeEntities('&nosuch; &Copy; &copy &')).toBe('&nosuch; &Copy; &copy &')
  })

  it('are read once, so an escaped entity stays one', () => {
    expect(decodeEntities('&amp;eacute; &amp;#233; &amp;amp;')).toBe('&eacute; &#233; &amp;')
  })

  it('read a number above sixteen bits whole, and one no character has as the replacement character', () => {
    expect(decodeEntities('&#128512;&#x1F600; &#233;&#xE9; &#0;&#x110000;&#xD800;')).toBe(
      '😀😀 éé \u{FFFD}\u{FFFD}\u{FFFD}'
    )
  })

  it('read the numbers Word wrote for its quotes and dashes as the characters it meant', () => {
    expect(decodeEntities('don&#146;t &#147;so&#148; &#150; &#151; &#128;5 &#129;')).toBe(
      'don’t “so” – — €5 \u{81}'
    )
  })
})

describe('entities in HTML, for any text (decision 376)', () => {
  it('give back text with none in it unchanged, and any character written as its number', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'grapheme' }).filter((text) => !text.includes('&')), (text) => {
        expect(decodeEntities(text)).toBe(text)
      })
    )
    fc.assert(
      fc.property(fc.string({ unit: 'grapheme', minLength: 1 }), (text) => {
        // Not the numbers Word gave its own characters, nor nothing.
        const shown = [...text].filter((char) => !/[\0\x80-\x9f]/.test(char))
        const written = shown.map((char) => `&#${char.codePointAt(0)};`).join('')
        expect(decodeEntities(written)).toBe(shown.join(''))
      })
    )
  })
})
