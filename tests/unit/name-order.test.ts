/**
 * Every list of notes and folders orders names as the tree does: numbers by their value, `Standup 2` before
 * `Standup 10`, and case aside (PROGRESS.md decision 330). The Start page's notes for today, the folders "Move to"
 * offers and the palette's ties compared names letter by letter, so `Standup 10` came before `Standup 2`.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { compareNames } from '../../src/shared/name-order'
import { todayForStart } from '../../src/shared/start-page'
import { moveChoices, VAULT_ROOT } from '../../src/renderer/src/lib/move-targets'

const dated = (title: string) => ({ relPath: `${title}.md`, title, mtime: 0, date: '2026-12-12' })

describe('names in order (decision 330)', () => {
  it('count their numbers, whether or not a space comes before them, and leave case aside', () => {
    expect(['Standup 10', 'Standup 2', 'standup 3'].sort(compareNames)).toEqual(['Standup 2', 'standup 3', 'Standup 10'])
    expect(['Lecture 10', 'Lecture1', 'Lecture 2'].sort(compareNames)).toEqual(['Lecture1', 'Lecture 2', 'Lecture 10'])
    expect(compareNames('Unit', 'unit')).toBe(0)
  })

  it('order the Start page’s notes for today', () => {
    const rows = todayForStart([], [dated('Standup 10'), dated('Standup 2')], '2026-12-12').notes
    expect(rows.map((row) => row.title)).toEqual(['Standup 2', 'Standup 10'])
  })

  it('order the folders a note can move to', () => {
    expect(moveChoices(['Week 10', 'Week 2', 'Archive'], 'Inbox/a.md')).toEqual([VAULT_ROOT, 'Archive', 'Week 2', 'Week 10'])
  })
})

describe('names in order, for any numbers (decision 330)', () => {
  it('follow the numbers’ values', () => {
    fc.assert(
      fc.property(fc.nat(100_000), fc.nat(100_000), (a, b) => {
        expect(Math.sign(compareNames(`Week ${a}`, `Week ${b}`))).toBe(Math.sign(a - b))
      })
    )
  })
})
