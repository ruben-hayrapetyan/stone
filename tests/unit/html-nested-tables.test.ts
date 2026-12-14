/**
 * A table inside a list item, a quote or a callout stays in it (PROGRESS.md decision 565, the third audit's import
 * 15). A table is written as one marked line until the end, and the item's indent or the quote's `> ` went before
 * that line alone, so its rows came out at the margin: the table ended the list, or split the quote in two.
 */
import fc from 'fast-check'
import { GFM, parser } from '@lezer/markdown'
import { describe, expect, it } from 'vitest'
import { htmlToMarkdown } from '../../src/main/html-markdown'

const editor = parser.configure(GFM)
const TABLE = '<table><tr><th>a</th><th>b</th></tr><tr><td>1</td><td>2</td></tr></table>'

/** The blocks each table of the markdown is in, as the editor's parser reads it, the innermost first. */
function tableContainers(markdown: string): string[][] {
  const found: string[][] = []
  editor.parse(markdown).iterate({
    enter: (node) => {
      if (node.name !== 'Table') return
      const containers: string[] = []
      for (let parent = node.node.parent; parent && parent.name !== 'Document'; parent = parent.parent) {
        containers.push(parent.name)
      }
      found.push(containers)
    }
  })
  return found
}

describe('a table inside a list item (third audit, import 15)', () => {
  it('is indented under its item, and the list goes on after it', () => {
    const markdown = htmlToMarkdown(`<ol><li>Install the tools:${TABLE}</li><li>Run the build.</li></ol>`)
    expect(markdown).toBe('1. Install the tools:\n\n   | a | b |\n   | --- | --- |\n   | 1 | 2 |\n\n2. Run the build.')
    expect(tableContainers(markdown)).toEqual([['ListItem', 'OrderedList']])
  })

  it('starts on its item’s line when it is the first thing in the item, which a blank line would leave empty', () => {
    const markdown = htmlToMarkdown(`<ul><li>${TABLE}</li><li>Next</li></ul>`)
    expect(markdown).toBe('- | a | b |\n  | --- | --- |\n  | 1 | 2 |\n\n- Next')
    expect(tableContainers(markdown)).toEqual([['ListItem', 'BulletList']])
  })

  it('is indented under an item of a list in a list, after the item’s paragraph', () => {
    const markdown = htmlToMarkdown(`<ul><li>Top<ul><li><p>Inner</p>${TABLE}<p>After</p></li></ul></li></ul>`)
    expect(tableContainers(markdown)).toEqual([['ListItem', 'BulletList', 'ListItem', 'BulletList']])
    expect(markdown).toContain('\n    | 1 | 2 |\n')
  })
})

describe('a table inside a quote or a callout (third audit, import 15)', () => {
  it('has each row behind the quote’s mark, and blank lines that keep the quote whole', () => {
    const markdown = htmlToMarkdown(`<blockquote><p>Before</p>${TABLE}<p>After</p></blockquote>`)
    expect(markdown).toBe('> Before\n>\n> | a | b |\n> | --- | --- |\n> | 1 | 2 |\n>\n> After')
    expect(tableContainers(markdown)).toEqual([['Blockquote']])
  })

  it('stays in a GitHub alert, in a Notion callout and in an item of a quoted list', () => {
    const alert =
      `<div class="markdown-alert markdown-alert-note"><p class="markdown-alert-title">Note</p>${TABLE}</div>`
    expect(tableContainers(htmlToMarkdown(alert))).toEqual([['Blockquote']])
    const callout =
      '<figure class="block-color-gray_background callout" style="white-space:pre-wrap;display:flex">' +
      `<div style="font-size:1.5em"><span class="icon">💡</span></div><div style="width:100%"><p>Costs</p>${TABLE}` +
      '</div></figure>'
    expect(tableContainers(htmlToMarkdown(callout))).toEqual([['Blockquote']])
    const quotedList = htmlToMarkdown(`<blockquote><ul><li>Item${TABLE}</li></ul></blockquote>`)
    expect(tableContainers(quotedList)).toEqual([['ListItem', 'BulletList', 'Blockquote']])
  })

  it('leaves a table at the margin, and one after words on their line, where they were', () => {
    expect(htmlToMarkdown(`<p>Intro:</p>${TABLE}<p>Next.</p>`)).toBe(
      'Intro:\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n\nNext.'
    )
    expect(htmlToMarkdown(`Intro:${TABLE}Next.`)).toBe('Intro:\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n\nNext.')
  })
})

describe('a table inside lists and quotes, for any nesting (third audit, import 15)', () => {
  const container = fc.constantFrom('ul', 'ol', 'blockquote')
  it('is read by the editor in the innermost of them', () => {
    fc.assert(
      fc.property(fc.array(container, { minLength: 1, maxLength: 3 }), fc.boolean(), (nesting, wordsFirst) => {
        const wrap = (inner: string, tag: string): string =>
          tag === 'blockquote' ? `<blockquote>${inner}</blockquote>` : `<${tag}><li>x${inner}</li></${tag}>`
        const html = nesting.reduceRight(wrap, wordsFirst ? `<p>Words</p>${TABLE}` : TABLE)
        const innermost = nesting[nesting.length - 1] === 'blockquote' ? 'Blockquote' : 'ListItem'
        const [containers] = tableContainers(htmlToMarkdown(html))
        expect(containers[0]).toBe(innermost)
        expect(containers.filter((name) => name === 'Blockquote' || name === 'ListItem').length).toBe(nesting.length)
      })
    )
  })
})
