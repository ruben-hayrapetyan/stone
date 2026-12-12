/**
 * A task line's inline code is code: its text stays as typed and nothing in it is read as a tag, a date, a
 * priority or an estimate (PROGRESS.md decision 220). The Tasks view showed `- [ ] style `div #main` today` as
 * "style `div ` today", with `main` among the task's tags.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { parseTaskLine, setDueOnLine, setPriorityOnLine, setScheduledOnLine } from '../../src/shared/task-syntax'

const task = (line: string) => parseTaskLine(line, 'x.md', 0, new Date(2026, 0, 15))!

describe('a task line’s inline code (decision 220)', () => {
  it('keeps a #word inside code in the text and out of the tags', () => {
    const parsed = task('- [ ] style `div #main` today #work')
    expect(parsed.text).toBe('style `div #main` today')
    expect(parsed.tags).toEqual(['work'])
  })

  it('reads no date, priority or estimate from inside code', () => {
    const parsed = task('- [ ] run `ls @2026-01-01 !high +2h ~2026-01-02` now @2026-02-03')
    expect(parsed.text).toBe('run `ls @2026-01-01 !high +2h ~2026-01-02` now')
    expect([parsed.due, parsed.scheduled, parsed.priority, parsed.estimate]).toEqual(['2026-02-03', null, 'none', null])
  })

  it('keeps the spaces inside code as typed, and tidies the rest', () => {
    expect(task('- [ ] ``a  `b`  c`` and   d').text).toBe('``a  `b`  c`` and d')
  })
})

describe('changing a task line with inline code (decision 220)', () => {
  it('sets a due date past a date inside code, and leaves the code as typed', () => {
    expect(setDueOnLine('- [ ] run `ls @2026-01-01  x` now', '2026-02-03')).toBe(
      '- [ ] run `ls @2026-01-01  x` now @2026-02-03'
    )
  })

  it('clears the due date outside code, not the one inside', () => {
    expect(setDueOnLine('- [ ] `@2026-01-01` @2026-01-05', null)).toBe('- [ ] `@2026-01-01`')
  })

  it('sets the scheduled day and the priority past ones inside code', () => {
    expect(setScheduledOnLine('- [ ] `~2026-01-01` x', '2026-03-01')).toBe('- [ ] `~2026-01-01` x ~2026-03-01')
    expect(setPriorityOnLine('- [ ] `!high` thing', 'low')).toBe('- [ ] `!high` thing !low')
  })
})

describe('a task line’s inline code, for any code (decision 220)', () => {
  it('comes through to the text whole, and gives no tags', () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[a-z #@!+~0-9:-]{1,20}$/), (code) => {
        const parsed = task(`- [ ] before \`${code}\` after`)
        expect(parsed.text).toBe(`before \`${code}\` after`)
        expect(parsed.tags).toEqual([])
      })
    )
  })

  it('comes through setting and clearing a due date whole', () => {
    const word = fc.stringMatching(/^[a-z ]{0,6}$/)
    const token = fc.constantFrom('@2026-01-01', '~2026-01-02', '!high', '@today', '📅 2026-01-03')
    const code = fc.tuple(word, token, word).map((parts) => parts.join(''))
    fc.assert(
      fc.property(code, fc.boolean(), (code, set) => {
        const line = setDueOnLine(`- [ ] before \`${code}\` after`, set ? '2026-05-06' : null)
        expect(line).toContain(`\`${code}\``)
      })
    )
  })
})
