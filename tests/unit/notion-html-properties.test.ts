/**
 * The properties table at the top of a page in Notion's HTML export is read as frontmatter (PROGRESS.md decision
 * 500), as the markdown export's `Name: value` lines are (decision 345), so both exports give the same note. It came
 * in as a table in the note's body (decision 396).
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { notionFrontmatter, notionHtmlProperties } from '../../src/main/notion-page'
import { yamlScalar } from '../../src/shared/frontmatter'

const icon = '<span class="icon property-icon"><svg viewBox="0 0 16 16"><path d="M1 1h14"></path></svg></span>'
const row = (kind: string, name: string, value: string): string =>
  `<tr class="property-row property-row-${kind}"><th>${icon}${name}</th><td>${value}</td></tr>`
const table = (...rows: string[]): string => `<table class="properties"><tbody>${rows.join('')}</tbody></table>`
const tag = (name: string): string => `<span class="selected-value select-value-color-red">${name}</span>`

describe('a Notion HTML page’s properties (decision 500)', () => {
  it('are frontmatter lines, as the markdown export’s are, and leave the page', () => {
    const page = `<header><h1 class="page-title">Trip</h1>${table(
      row('status', 'Status', '<span class="status-value"><div class="status-dot"></div>In progress</span>'),
      row('multi_select', 'Tags', `${tag('Big idea')}${tag('Work')}`),
      row('text', 'Owner name', 'Ann &amp; Bo'),
      row('url', 'Link', '<a href="https://x.com/a">https://x.com/a</a>')
    )}</header><div class="page-body"><p>Body.</p></div>`
    expect(notionHtmlProperties(page)).toEqual({
      properties: ['status: In progress', 'tags: [Big-idea, Work]', 'owner-name: Ann & Bo', 'link: https://x.com/a'],
      html: '<header><h1 class="page-title">Trip</h1></header><div class="page-body"><p>Body.</p></div>'
    })
  })

  it('read a date without its @, and a checkbox as Yes or No, quoted as YAML needs', () => {
    const page = table(
      row('date', 'Due', '<time>@December 1, 2026</time>'),
      row('checkbox', 'Done', '<div class="checkbox checkbox-on"></div>'),
      row('checkbox', 'Paid', '<div class="checkbox checkbox-off"></div>')
    )
    // A date written as a day since decision 502, as the markdown export's is.
    expect(notionHtmlProperties(page).properties).toEqual(['due: 2026-12-01', "done: 'Yes'", "paid: 'No'"])
  })

  it('leave out an empty one, and a page with no table as it is', () => {
    expect(notionHtmlProperties(table(row('text', 'Notes', ' ')))).toEqual({ properties: [], html: '' })
    const plain = '<p>A table of its own: <table><tr><th>A</th><td>1</td></tr></table></p>'
    expect(notionHtmlProperties(plain)).toEqual({ properties: [], html: plain })
  })
})

describe('a Notion page’s frontmatter (decision 500)', () => {
  it('holds its properties, or is nothing without any', () => {
    expect(notionFrontmatter(['status: Done', 'tags: [Work]'])).toBe('---\nstatus: Done\ntags: [Work]\n---\n\n')
    expect(notionFrontmatter([])).toBe('')
  })
})

describe('a Notion HTML page’s properties, for any words (decision 500)', () => {
  it('are each one frontmatter line holding its words', () => {
    const words = fc.stringMatching(/^[A-Za-z]{2,6}( [A-Za-z]{2,6}){0,2}$/)
    fc.assert(
      fc.property(words, words, (name, value) => {
        const [line] = notionHtmlProperties(table(row('text', name, value))).properties
        expect(line).toBe(`${name.toLowerCase().replace(/\s+/g, '-')}: ${yamlScalar(value)}`)
      })
    )
  })
})
