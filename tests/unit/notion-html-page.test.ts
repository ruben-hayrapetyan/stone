/**
 * A page from Notion's HTML export comes in as its markdown export does: without its icons, and with its toggle
 * headings as headings (PROGRESS.md decision 603, the third audit's import-clip 27). Home's icon 🏠 was a paragraph
 * above `# Home`, links to pages read `📄Fix bug`, and a toggle heading was a plain paragraph.
 */
import { describe, expect, it } from 'vitest'
import { htmlToMarkdown } from '../../src/main/html-markdown'
import { notionHtmlPage } from '../../src/main/notion-page'

const read = (body: string): string => htmlToMarkdown(notionHtmlPage(`<article class="page sans">${body}</article>`))

describe('a page from Notion’s HTML export (decision 603)', () => {
  it('leaves out the page’s icon, an emoji or a picture', () => {
    const header = (icon: string): string =>
      `<header><div class="page-header-icon undefined">${icon}</div><h1 class="page-title">Home</h1></header>`
    expect(read(`${header('<span class="icon">🏠</span>')}<p>Start here.</p>`)).toBe('# Home\n\nStart here.')
    const picture = '<img class="icon" src="https://www.notion.so/icons/home.svg"/>'
    expect(read(`${header(picture)}<p>Hi.</p>`)).toBe('# Home\n\nHi.')
  })

  it('leaves out the icon in a link to a page, keeping the page’s name', () => {
    const link = '<a href="Fix%20bug.html"><span class="icon">📄</span>Fix bug</a>'
    expect(read(`<figure class="link-to-page">${link}</figure>`)).toBe('[Fix bug](Fix%20bug.html)')
    const icon = '<img class="icon" src="https://www.notion.so/icons/doc.svg"/>'
    expect(read(`<p>See <a href="Plan.html">${icon}Plan</a>.</p>`)).toBe('See [Plan](Plan.html).')
  })

  it('keeps a callout’s icon, which says what kind of callout it is', () => {
    const callout =
      '<figure class="block-color-gray_background callout" style="white-space:pre-wrap;display:flex" id="c1">' +
      '<div style="font-size:1.5em"><span class="icon">💡</span></div>' +
      '<div style="width:100%"><p>Draft.</p></div></figure>'
    expect(read(callout)).toBe(htmlToMarkdown(callout))
  })

  it('reads a toggle heading as the heading it is, by its size, with what it holds under it', () => {
    const toggle = (size: string): string =>
      `<details open=""><summary style="font-weight:600;font-size:${size};line-height:1.3;margin:0">Plans</summary>` +
      '<div class="indented"><p>Inside.</p></div></details>'
    expect(read(toggle('1.875em'))).toBe('# Plans\n\nInside.')
    expect(read(toggle('1.5em'))).toBe('## Plans\n\nInside.')
    expect(read(toggle('1.25em'))).toBe('### Plans\n\nInside.')
  })

  it('leaves a plain toggle a toggle’s words', () => {
    const toggle = '<details open=""><summary>More</summary><div class="indented"><p>Inside.</p></div></details>'
    expect(read(toggle)).toBe(htmlToMarkdown(`<article class="page sans">${toggle}</article>`))
  })
})
