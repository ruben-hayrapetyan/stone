/**
 * A link between pages of Notion's HTML export (PROGRESS.md decision 397). Its markdown export links a page as
 * `[Sale](Sale%20<hash>.md)`, which the import leads to where the page went (decision 349), but its HTML export links
 * `Sale%20<hash>.html`, which the import left as it was: a link to a file the vault does not hold.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { notionLinks } from '../../src/main/import-paths'

const hash = '0123456789abcdef0123456789abcdef'

describe('a link between pages of Notion’s HTML export (decision 397)', () => {
  const pages = new Map([
    [`trip ${hash}/packing ${hash}`, 'Imported/Trip/Packing'],
    [`sale ${hash}`, 'Imported/Sale']
  ])

  it('leads by path to where the page went, as one from the markdown export does', () => {
    const body = `See [Packing](Packing%20${hash}.html) and [the sale](../Sale%20${hash}.html).`
    expect(notionLinks(body, `Trip ${hash}`, pages)).toBe(
      'See [[Imported/Trip/Packing|Packing]] and [[Imported/Sale|the sale]].'
    )
  })

  it('names a page the export did not hold by its name', () => {
    expect(notionLinks(`[Elsewhere](Elsewhere%20${hash}.html)`, '', pages)).toBe('[[Elsewhere]]')
  })

  it('leaves a web page as it was written', () => {
    const body = '[Docs](https://example.org/index.html)'
    expect(notionLinks(body, '', pages)).toBe(body)
  })
})

describe('a link between pages of Notion’s HTML export, for any page (decision 397)', () => {
  it('leads where the page went', () => {
    const name = fc.stringMatching(/^[A-Za-z0-9][A-Za-z0-9 ]{0,10}[A-Za-z0-9]$/)
    fc.assert(
      fc.property(name, (page) => {
        const placedAt = new Map([[`${page} ${hash}`.toLowerCase(), `Imported/${page}`]])
        const href = `${encodeURIComponent(`${page} ${hash}`)}.html`
        expect(notionLinks(`[x](${href})`, '', placedAt)).toBe(`[[Imported/${page}|x]]`)
      })
    )
  })
})
