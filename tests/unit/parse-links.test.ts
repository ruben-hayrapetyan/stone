/**
 * A markdown link whose path holds a `%` that starts no escape, `[the sale](50%off.md)`, keeps its note in the index.
 * The index decoded it with nothing to catch the error, so the whole note was left out of the index, and saving it
 * took it away as if it were deleted (PROGRESS.md decision 264). Such a `%` is now taken as written (decision 483).
 */
import { describe, expect, it } from 'vitest'
import { parseNote } from '../../src/main/vault/parse'

const stat = { mtimeMs: 0, birthtimeMs: 0, size: 0 }

describe('a markdown link whose path holds a stray % (decisions 264, 483)', () => {
  it('is read with the % as written, and the rest of the note as usual', () => {
    const meta = parseNote('Sales.md', '/v/Sales.md', '# Sales\n\nSee [the sale](50%off.md), [u](Plan.md) and [[Goals]] #promo\n', stat).meta
    expect(meta.title).toBe('Sales')
    expect(meta.links.sort()).toEqual(['50%off', 'Goals', 'Plan'])
    expect(meta.tags).toEqual(['promo'])
  })

  it('still reads a path whose escapes are whole', () => {
    expect(parseNote('Sales.md', '/v/Sales.md', '[the sale](50%25off.md) and [plan](My%20Plan.md)\n', stat).meta.links.sort()).toEqual([
      '50%off',
      'My Plan'
    ])
  })
})
