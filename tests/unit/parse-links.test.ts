/**
 * A markdown link whose path holds a `%` that starts no escape, `[the sale](50%off.md)`, goes nowhere when it is
 * followed (decision 194). The index decoded it with nothing to catch the error, so the whole note was left out of
 * the index, and saving it took it away as if it were deleted (PROGRESS.md decision 264).
 */
import { describe, expect, it } from 'vitest'
import { parseNote } from '../../src/main/vault/parse'

const stat = { mtimeMs: 0, birthtimeMs: 0, size: 0 }

describe('a markdown link whose path does not decode (decision 264)', () => {
  it('is no link, and the rest of the note is read as usual', () => {
    const meta = parseNote('Sales.md', '/v/Sales.md', '# Sales\n\nSee [the sale](50%off.md), [u](Plan.md) and [[Goals]] #promo\n', stat).meta
    expect(meta.title).toBe('Sales')
    expect(meta.links.sort()).toEqual(['Goals', 'Plan'])
    expect(meta.tags).toEqual(['promo'])
  })

  it('still reads a path whose escapes are whole', () => {
    expect(parseNote('Sales.md', '/v/Sales.md', '[the sale](50%25off.md) and [plan](My%20Plan.md)\n', stat).meta.links.sort()).toEqual([
      '50%off',
      'My Plan'
    ])
  })
})
