/**
 * A priority set on an Obsidian Tasks line replaces its mark with that level's, `⏫` to `🔽`, and clearing it takes the
 * mark away; `⏬`, the plugin's lowest, reads as low (PROGRESS.md decision 309). Setting one added Stone's `!low`
 * beside the old mark, which Obsidian Tasks still read and the task's text still showed, and clearing changed nothing.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { parseTaskLine, setPriorityOnLine } from '../../src/shared/task-syntax'
import type { Priority } from '../../src/shared/types'

const read = (raw: string) => parseTaskLine(raw, 'N.md', 0)!

describe('a priority on an Obsidian Tasks line (decision 309)', () => {
  it('is set by replacing its mark with the level’s', () => {
    expect(setPriorityOnLine('- [ ] Pay ⏫ 📅 2026-01-01', 'low')).toBe('- [ ] Pay 🔽 📅 2026-01-01')
    expect(setPriorityOnLine('- [ ] Pay 🔽', 'urgent')).toBe('- [ ] Pay 🔺')
    expect(setPriorityOnLine('- [ ] Pay ⏬', 'medium')).toBe('- [ ] Pay 🔼')
  })

  it('is cleared by taking the mark away', () => {
    expect(setPriorityOnLine('- [ ] Pay 🔺 📅 2026-01-01', 'none')).toBe('- [ ] Pay 📅 2026-01-01')
  })

  it('reads the lowest mark as low, and keeps it out of the text', () => {
    expect(read('- [ ] Tidy the shed ⏬')).toMatchObject({ text: 'Tidy the shed', priority: 'low' })
  })

  it('is set in Stone’s syntax on a line without a mark, as before', () => {
    expect(setPriorityOnLine('- [ ] Pay !high', 'low')).toBe('- [ ] Pay !low')
    expect(setPriorityOnLine('- [ ] Pay', 'medium')).toBe('- [ ] Pay !medium')
  })
})

describe('a priority on an Obsidian Tasks line, for any level and mark (decision 309)', () => {
  const level = fc.constantFrom<Priority>('urgent', 'high', 'medium', 'low', 'none')

  it('reads back as the level set, with no mark in the text', () => {
    fc.assert(
      fc.property(fc.constantFrom('🔺', '⏫', '🔼', '🔽', '⏬'), level, (mark, wanted) => {
        const task = read(setPriorityOnLine(`- [ ] Pay the rent ${mark}`, wanted))
        expect(task.priority).toBe(wanted)
        expect(task.text).toBe('Pay the rent')
      })
    )
  })
})
