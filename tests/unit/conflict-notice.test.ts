import { describe, expect, it } from 'vitest'
import { conflictCopyName, conflictMessage } from '../../src/renderer/src/lib/conflict-notice'

describe('conflictMessage', () => {
  it('names the note that changed outside Stone, says which copy was saved, and where the other one is (decision 168)', () => {
    expect(conflictMessage('Projects/Plan.md', 'Projects/Plan (conflict 2026-12-06 10.15.00).md')).toBe(
      '“Plan” was changed outside Stone while you were editing it. Your version was saved, and the other one is kept as “Plan (conflict 2026-12-06 10.15.00)”.'
    )
  })

  it('does not blame another device: a sync, another program or a hand edit all look the same from here', () => {
    expect(conflictMessage('Plan.md', 'Plan (conflict x).md')).not.toMatch(/device|remote/i)
  })
})

describe('conflictCopyName', () => {
  it('is the copy’s file name without its folder or .md', () => {
    expect(conflictCopyName('A/B/Plan (conflict x).md')).toBe('Plan (conflict x)')
    expect(conflictCopyName('Plan (conflict x).MD')).toBe('Plan (conflict x)')
  })
})
