/**
 * What a page does not show stays out of a clip or an import (PROGRESS.md decision 386). The clipper takes a
 * page's article as it stands: a notice marked `hidden`, a `<template>`, a closed `<dialog>` and a span styled
 * `display:none` came in as words. A page's furniture, a `<nav>` or an `<svg>`, ended at the first close of its
 * name, so one holding another of its kind left its tail; and a comment opener written in a script's string ate
 * the page up to the next comment.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { htmlToMarkdown } from '../../src/main/html-markdown'

describe('what a page does not show (decision 386)', () => {
  it('leaves out an XML declaration and a doctype, which Evernote writes in every note (third audit, import 1)', () => {
    const declared = '<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n'
    const doctype = '<!DOCTYPE en-note SYSTEM "http://xml.evernote.com/pub/enml2.dtd">\n'
    expect(htmlToMarkdown(`${declared}${doctype}<en-note><div>First words</div></en-note>`)).toBe('First words')
    expect(htmlToMarkdown('<p>Before</p><?php echo 1; ?><p>After</p>')).toBe('Before\n\nAfter')
  })

  it('leaves out an element marked hidden, with all it holds', () => {
    const html = '<p>Shown</p><div hidden><div>Cookie notice</div>Accept</div><p>After</p>'
    expect(htmlToMarkdown(html)).toBe('Shown\n\nAfter')
    expect(htmlToMarkdown('<p>Shown</p><DIV HIDDEN="hidden">gone</DIV>')).toBe('Shown')
  })

  it('keeps text folded until a search finds it, and reads an attribute by its whole name', () => {
    expect(htmlToMarkdown('<section hidden="until-found"><p>Folded</p></section>')).toBe('Folded')
    expect(htmlToMarkdown('<p aria-hidden="true">Icon text</p>')).toBe('Icon text')
    expect(htmlToMarkdown('<p title="the hidden truth">Kept</p>')).toBe('Kept')
  })

  it('leaves out what is styled not to display', () => {
    expect(htmlToMarkdown('<p>Shown <span style="display:none">secret</span>end</p>')).toBe('Shown end')
    expect(htmlToMarkdown("<p>a<span style='color: red; display: none !important'>b</span></p>")).toBe('a')
    expect(htmlToMarkdown('<p>a<span style=display:none>b</span></p>')).toBe('a')
    expect(htmlToMarkdown('<p>a <span style="display: inline">b</span></p>')).toBe('a b')
  })

  it('leaves out a template and a dialog that is not open', () => {
    expect(htmlToMarkdown('<p>Shown</p><template><p>Row</p></template>')).toBe('Shown')
    expect(htmlToMarkdown('<dialog><p>Sign up</p></dialog><dialog open><p>Open one</p></dialog>')).toBe('Open one')
  })

  it('leaves out a hidden picture, and a hidden element closed in its own tag', () => {
    expect(htmlToMarkdown('<p>a<img hidden src="x.png">b</p>')).toBe('ab')
    expect(htmlToMarkdown('<div hidden="hidden"/><p>Real</p>')).toBe('Real')
  })

  it('takes nothing more when a hidden element never closes', () => {
    expect(htmlToMarkdown('<div hidden><p>Unclosed</p>')).toBe('Unclosed')
  })

  it('leaves out furniture holding another of its kind whole', () => {
    expect(htmlToMarkdown('<nav><nav>Inner</nav>Outer links</nav><p>Text</p>')).toBe('Text')
    expect(htmlToMarkdown('<svg><svg><rect/></svg><text>Label</text></svg><p>Text</p>')).toBe('Text')
  })

  it('reads a script’s text as text, so a tag or a comment opener in it is neither', () => {
    expect(htmlToMarkdown('<script>var s = "<!--";</script><p>Real</p><!-- note -->')).toBe('Real')
    expect(htmlToMarkdown('<div hidden><script>"</div>"</script>gone</div><p>Real</p>')).toBe('Real')
  })

  it('takes the rest of the page into a comment or a script that never closes, as a browser does', () => {
    expect(htmlToMarkdown('<p>a</p><!-- open <p>b</p>')).toBe('a')
    expect(htmlToMarkdown('<p>a</p><script>var b = 1')).toBe('a')
  })
})

describe('what a page does not show, for any nesting (decision 386)', () => {
  it('stays out, and what it shows comes in', () => {
    const word = fc.stringMatching(/^[a-z]{1,8}$/)
    fc.assert(
      fc.property(word, word, word, fc.integer({ min: 0, max: 4 }), (before, hidden, after, depth) => {
        const inner = `${'<div>'.repeat(depth)}<p>${hidden}</p>${'</div>'.repeat(depth)}`
        const html = `<p>${before}</p><div hidden>${inner}<p>${hidden}</p></div><p>${after}</p>`
        expect(htmlToMarkdown(html)).toBe(`${before}\n\n${after}`)
      })
    )
  })
})
