import { describe, expect, it } from 'vitest'
import { versionLabel, versionsHeading } from '../../src/renderer/src/lib/version-text'

describe('the Versions panel’s words (decision 170)', () => {
  it('counts one earlier version without a plural', () => {
    expect(versionsHeading(1)).toBe('1 earlier version')
    expect(versionsHeading(4)).toBe('4 earlier versions')
  })

  it('names a version by its day and time, with the year only when it is not this year', () => {
    const now = new Date(2026, 11, 11, 15, 0).getTime()
    expect(versionLabel(new Date(2026, 11, 4, 14, 2).getTime(), now)).not.toContain('2026')
    expect(versionLabel(new Date(2025, 11, 4, 14, 2).getTime(), now)).toContain('2025')
  })
})
