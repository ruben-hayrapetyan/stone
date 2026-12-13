/**
 * Only a Notion database's pages have properties (PROGRESS.md decision 501). The markdown import read every `Name:
 * value` line under a page's title as one, so a plain page opening "Goal: finish the report" lost that line from its
 * body to its frontmatter. Properties are now read for a page in a database's folder, the one its `.csv` is named
 * for, and for a page exported on its own, which comes with no `.csv`.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { readsProperties } from '../../src/main/notion-page'

const pages = ['Home abc.md', 'Notes def.md', 'Tasks 123.md', 'Tasks 123/Row one.md', 'Home abc/Sub page.md']

describe('a Notion page’s properties are read (decision 501)', () => {
  it('for a page in the folder a database’s .csv is named for', () => {
    expect(readsProperties('Tasks 123/Row one.md', pages, ['Tasks 123.csv'])).toBe(true)
    expect(readsProperties('Tasks 123/Row one.md', pages, ['Tasks 123_all.csv', 'Tasks 123.csv'])).toBe(true)
    expect(readsProperties('Tasks 123/Row one.md', pages, ['tasks 123_ALL.CSV'])).toBe(true)
  })

  it('not for a plain page, beside others or under one', () => {
    const tables = ['Tasks 123.csv']
    expect(['Home abc.md', 'Notes def.md', 'Home abc/Sub page.md'].map((page) => readsProperties(page, pages, tables)))
      .toEqual([false, false, false])
    expect(readsProperties('Other/Row.md', ['Other/Row.md', 'Other/Two.md'], ['Tasks 123.csv'])).toBe(false)
  })

  it('for a page exported on its own, the one page at the export’s top, in a folder of the export’s or not', () => {
    expect(readsProperties('Row one.md', ['Row one.md', 'Row one/Sub.md'], [])).toBe(true)
    expect(readsProperties('Export-1/Row one.md', ['Export-1/Row one.md'], [])).toBe(true)
    expect(readsProperties('Row one/Sub.md', ['Row one.md', 'Row one/Sub.md'], [])).toBe(false)
  })
})

describe('a Notion page’s properties, for any database (decision 501)', () => {
  it('are read for its rows, and not for pages beside it', () => {
    const name = fc.stringMatching(/^[A-Z][a-z]{1,8} [0-9a-f]{4}$/)
    fc.assert(
      fc.property(name, name, (database, page) => {
        const all = [`${database}.md`, `${page}.md`, `${database}/${page}.md`]
        expect(readsProperties(`${database}/${page}.md`, all, [`${database}.csv`])).toBe(true)
        expect(readsProperties(`${page}.md`, all, [`${database}.csv`])).toBe(false)
      })
    )
  })
})
