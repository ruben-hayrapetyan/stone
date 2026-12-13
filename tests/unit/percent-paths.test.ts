/**
 * A `%` that starts no escape in a link's path is taken as written, as a browser reads such an address (PROGRESS.md
 * decision 483). `[the sale](50%off.md)` went nowhere when followed, and backlinks, the Links panel and renaming
 * passed it by (decision 264), while an embedded `![](50%off.png)` took the path as written and showed the file.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { parseNote } from '../../src/main/vault/parse'
import { assetPathOf } from '../../src/shared/attachments'
import { linkLines } from '../../src/shared/link-lines'
import { rewriteLinks } from '../../src/shared/link-rewrite'
import { decodePath, markdownLinkGoal } from '../../src/shared/markdown-link'

const stat = { mtimeMs: 0, birthtimeMs: 0, size: 0 }

describe('decodePath (decision 483)', () => {
  it('takes a stray % as written', () => {
    expect(decodePath('50%off.md')).toBe('50%off.md')
    expect(decodePath('100%')).toBe('100%')
  })

  it('still reads the whole escapes around it', () => {
    expect(decodePath('50%off%20sale.md')).toBe('50%off sale.md')
    expect(decodePath('50%25off.md')).toBe('50%off.md')
  })

  it('keeps an escape that is no letter of UTF-8 as written, and reads the next', () => {
    expect(decodePath('%E9t%C3%A9.md')).toBe('%E9té.md')
  })
})

describe('a link to a note with a stray % in its path (decision 483)', () => {
  it('is followed to the note', () => {
    const vault = (relPath: string): boolean => relPath === '50%off.md'
    expect(markdownLinkGoal('50%off.md', 'Sales.md', vault)).toEqual({ kind: 'note', target: '50%off' })
  })

  it('is read by the index as a link', () => {
    expect(parseNote('Sales.md', '/v/Sales.md', 'See [the sale](50%off.md)\n', stat).meta.links).toEqual(['50%off'])
  })

  it('is listed among the note’s links', () => {
    const lines = linkLines('See [the sale](50%off.md)\n', (name) => name === '50%off')
    expect(lines.map((line) => line.text)).toEqual(['See [the sale](50%off.md)'])
  })

  it('follows the note through a rename', () => {
    const rewritten = rewriteLinks('See [the sale](50%off.md)\n', {
      source: { before: 'Sales.md', after: 'Sales.md' },
      moves: new Map([['50%off.md', 'Deal.md']]),
      resolve: (name) => (name === '50%off' ? '50%off.md' : null)
    })
    expect(rewritten).toBe('See [the sale](Deal.md)\n')
  })

  it('names a picture by the same rule as a note', () => {
    expect(assetPathOf('50%off%20banner.png', 'A')).toBe('A/50%off banner.png')
  })
})

describe('decodePath, for any path', () => {
  it('reads back any name written with its escapes, and never fails', () => {
    fc.assert(
      fc.property(fc.string(), (name) => {
        expect(decodePath(encodeURIComponent(name))).toBe(name)
        expect(typeof decodePath(name)).toBe('string')
      })
    )
  })
})
