/**
 * Obsidian Tasks' dates, priorities and repeats are marked in the editor as Stone's own are (third audit, editor 11).
 * Stone reads a task in either syntax (decision 305), but marked only its own, so `📅 2026-12-01` on an overdue task
 * was plain text where `@2026-12-01` was red.
 */
import { describe, expect, it } from 'vitest'
import { scanTokens } from '../../src/renderer/src/editor/token-scan'
import { TASKS_PLUGIN_FIELDS } from '../../src/shared/task-syntax'

const found = (text: string): Record<string, string[]> =>
  Object.fromEntries(
    Object.entries(TASKS_PLUGIN_FIELDS).map(([field, re]) => [field, scanTokens(text, re, 1).map((token) => token.value)])
  )

describe('Obsidian Tasks’ fields in a line (third audit, editor 11)', () => {
  it('are found with their dates, levels and rules', () => {
    expect(found('- [ ] Pay rent 📅 2026-12-01 ⏳ 2026-11-28 🛫 2026-11-20 ⏫ 🔁 every month on the 1st')).toEqual({
      due: ['📅 2026-12-01'],
      scheduled: ['⏳ 2026-11-28', '🛫 2026-11-20'],
      priority: ['⏫'],
      recur: ['🔁 every month on the 1st']
    })
  })

  it('know every level of priority, and a rule done when it is done', () => {
    expect(found('a 🔺 b ⏫ c 🔼 d 🔽 e ⏬').priority).toEqual(['🔺', '⏫', '🔼', '🔽', '⏬'])
    expect(found('- [ ] Water 🔁 every week when done 📅 2026-12-01').recur).toEqual(['🔁 every week when done'])
    expect(found('- [ ] Walk 🔁 every day').recur).toEqual(['🔁 every day'])
  })

  it('are not found in a word, or as a date with no day', () => {
    expect(found('x📅 2026-12-01 and 📅 soon, a⏫b')).toEqual({ due: [], scheduled: [], priority: [], recur: [] })
  })
})
