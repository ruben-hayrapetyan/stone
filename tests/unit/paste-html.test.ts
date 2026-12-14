/**
 * A paste holding formatted text comes in as markdown, as Obsidian's does (PROGRESS.md decision 553, the third audit's
 * editor 15). Only HTML that says something markdown can — marks, links, lists, tables, headings, quotes, code or
 * pictures — is converted: a copy from a code editor or a terminal is coloured spans, and its plain text is the copy.
 */
import { describe, expect, it } from 'vitest'
import { htmlWorthConverting } from '../../src/renderer/src/lib/paste-html'
import { htmlToMarkdown } from '../../src/main/html-markdown'

describe('htmlWorthConverting', () => {
  it('is true for marks, links, lists, tables, headings, quotes, code and pictures', () => {
    for (const html of [
      '<p>Hello <b>bold</b></p>',
      'An <em>aside</em>',
      '<a href="https://x.org">link</a>',
      '<ul><li>one</li></ul>',
      '<ol start="2"><li>two</li></ol>',
      '<table><tr><td>a</td></tr></table>',
      '<h2>Title</h2>',
      '<blockquote>Said</blockquote>',
      '<pre>code</pre>',
      'Run <code>npm test</code>',
      '<img src="a.png">',
      '<del>gone</del> and <s>struck</s>'
    ]) {
      expect(htmlWorthConverting(html), html).toBe(true)
    }
  })

  it('is false for text in coloured spans and blocks, as a code editor or a terminal copies it', () => {
    const vscode =
      '<meta charset="utf-8"><div style="color: #d4d4d4;"><div>' +
      '<span style="color: #569cd6;">const</span> a = 1</div></div>'
    expect(htmlWorthConverting(vscode)).toBe(false)
    expect(htmlWorthConverting('<p>Just words</p><br><p>More</p>')).toBe(false)
    expect(htmlWorthConverting('')).toBe(false)
  })

  it('is false for a link with no address, and for a tag name that only begins like one', () => {
    expect(htmlWorthConverting('<a name="top">Top</a>')).toBe(false)
    expect(htmlWorthConverting('<span>x</span><section>y</section><bdi>z</bdi>')).toBe(false)
  })
})

describe('a fragment a browser puts on the clipboard, converted', () => {
  it('keeps its bold, its link and its list', () => {
    const html =
      '<meta charset="utf-8"><!--StartFragment--><p>Hello <b>bold</b> <a href="https://x.org">link</a></p>' +
      '<ul><li>one</li><li>two</li></ul><!--EndFragment-->'
    expect(htmlToMarkdown(html)).toBe('Hello **bold** [link](https://x.org)\n\n- one\n- two')
  })

  it('keeps a table', () => {
    const html = '<table><tr><th>Name</th><th>Age</th></tr><tr><td>Ann</td><td>30</td></tr></table>'
    expect(htmlToMarkdown(html)).toBe('| Name | Age |\n| --- | --- |\n| Ann | 30 |')
  })
})
