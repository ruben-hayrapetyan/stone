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
// A page link the import cannot place.
const noLink = (): null => null
const tag = (name: string): string => `<span class="selected-value select-value-color-red">${name}</span>`

describe('a Notion HTML page’s properties (decision 500)', () => {
  it('are frontmatter lines, as the markdown export’s are, and leave the page', () => {
    const page = `<header><h1 class="page-title">Trip</h1>${table(
      row('status', 'Status', '<span class="status-value"><div class="status-dot"></div>In progress</span>'),
      row('multi_select', 'Tags', `${tag('Big idea')}${tag('Work')}`),
      row('text', 'Owner name', 'Ann &amp; Bo'),
      row('url', 'Link', '<a href="https://x.com/a">https://x.com/a</a>')
    )}</header><div class="page-body"><p>Body.</p></div>`
    expect(notionHtmlProperties(page, noLink)).toEqual({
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
    expect(notionHtmlProperties(page, noLink).properties).toEqual(['due: 2026-12-01', "done: 'Yes'", "paid: 'No'"])
  })

  it('leave out an empty one, and a page with no table as it is', () => {
    expect(notionHtmlProperties(table(row('text', 'Notes', ' ')), noLink)).toEqual({ properties: [], html: '' })
    const plain = '<p>A table of its own: <table><tr><th>A</th><td>1</td></tr></table></p>'
    expect(notionHtmlProperties(plain, noLink)).toEqual({ properties: [], html: plain })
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
        const [line] = notionHtmlProperties(table(row('text', name, value)), noLink).properties
        expect(line).toBe(`${name.toLowerCase().replace(/\s+/g, '-')}: ${yamlScalar(value)}`)
      })
    )
  })
})

describe('a Notion HTML page’s relation (third audit, import 11)', () => {
  const budgetPage = '../Budget%20(2024)%200123456789abcdef0123456789abcdef.html'
  const budget = `<a href="${budgetPage}"><img class="icon" src="x.svg"/>Budget (2024)</a>`
  const pages = new Map([
    [budgetPage, 'Imported/Budget (2024)'],
    ['../Q%26A.html', 'Imported/Q&A']
  ])
  const linkTo = (href: string, label: string): string | null =>
    pages.has(href) ? `[[${pages.get(href)}|${label}]]` : null

  it('comes in as links to where its pages went, which Stone reads as a relation', () => {
    const relation = row('relation', 'Project', `${budget}, <a href="../Q%26A.html">Q&amp;A</a>`)
    expect(notionHtmlProperties(table(relation), linkTo).properties).toEqual([
      "project: '[[Imported/Budget (2024)|Budget (2024)]], [[Imported/Q&A|Q&A]]'"
    ])
  })

  it('keeps a web address, and the name of what it cannot place, as words', () => {
    const page = table(
      row('url', 'Link', '<a href="https://x.com/a">https://x.com/a</a>'),
      row('file', 'Files', '<a href="Trip/plan.pdf">plan.pdf</a>')
    )
    expect(notionHtmlProperties(page, linkTo).properties).toEqual(['link: https://x.com/a', 'files: plan.pdf'])
  })
})
