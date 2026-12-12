/**
 * A task's words leave out the Obsidian Tasks fields Stone does not use: created `➕`, cancelled `❌`, id `🆔`,
 * depends-on `⛔` and on-completion `🏁` (PROGRESS.md decision 310). They were read as words, so a task list showed
 * "Pay the rent ➕ 2026-12-01 🆔 rent". The line keeps them; only the words shown leave them out.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { parseTaskLine } from '../../src/shared/task-syntax'

const text = (raw: string): string => parseTaskLine(raw, 'N.md', 0)!.text

describe('the Obsidian Tasks fields Stone does not use (decision 310)', () => {
  it('are left out of a task’s words', () => {
    expect(text('- [ ] Pay the rent ➕ 2026-12-01 📅 2026-12-20')).toBe('Pay the rent')
    expect(text('- [-] Book the hall ❌ 2026-12-02')).toBe('Book the hall')
    expect(text('- [ ] Draft 🆔 draft-1')).toBe('Draft')
    expect(text('- [ ] Review ⛔ draft-1,notes_2')).toBe('Review')
    expect(text('- [ ] Review ⛔ draft-1, notes_2 soon')).toBe('Review soon')
    expect(text('- [ ] Water 🔁 every day 🏁 delete')).toBe('Water')
  })

  it('leave the words around them, and a mark with no value stays a word', () => {
    expect(text('- [ ] Ask ➕ 2026-12-01 about the lease')).toBe('Ask about the lease')
    expect(text('- [ ] Plus ➕ sign')).toBe('Plus ➕ sign')
    expect(text('- [ ] Finish 🏁 line')).toBe('Finish 🏁 line')
  })

  it('stay in a code span', () => {
    expect(text('- [ ] Explain `🆔 abc` to the team')).toBe('Explain `🆔 abc` to the team')
  })
})

describe('the Obsidian Tasks fields, for any words and ids (decision 310)', () => {
  const words = fc.stringMatching(/^[A-Za-z][A-Za-z ]{0,10}[A-Za-z]$/)
  const id = fc.stringMatching(/^[a-z0-9_-]{1,8}$/)

  it('leave the words alone', () => {
    fc.assert(
      fc.property(words, id, id, (shown, own, other) => {
        expect(text(`- [ ] ${shown} 🆔 ${own} ⛔ ${own},${other} ➕ 2026-01-01`)).toBe(shown.replace(/\s+/g, ' '))
      })
    )
  })
})
