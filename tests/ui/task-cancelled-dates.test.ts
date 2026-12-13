/**
 * The editor doesn't mark a cancelled task's past day as overdue (PROGRESS.md decision 429). It coloured the `@date`
 * of any task not done as late, so `- [-] Fix the gate @2026-01-05`, given up on, showed its day in red, as views did
 * until decision 427.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Chores.md': '# Chores\n\n- [-] Fix the gate @2026-01-05\n- [ ] Pay rent @2026-01-05\n- [x] Buy milk @2026-01-05\n'
  })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', JSON.stringify('Chores.md'))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

/** Each dated task line's words before its day, beside whether its day is marked overdue. */
const marks = (): [string, boolean][] =>
  ok(
    dir,
    'eval',
    `[...document.querySelectorAll('.cm-line')].filter((line) => line.querySelector('.tok-due')).map((line) =>
      [line.textContent.split('@')[0].trim(), line.querySelector('.tok-due--overdue') !== null])`
  ).value as [string, boolean][]

describe("a cancelled task's past day in the editor (decision 429)", () => {
  it('is not marked overdue, where an open one is', async () => {
    const lines = await until(marks, (found) => found.length === 3, 15_000)
    expect(lines.map(([, overdue]) => overdue)).toEqual([false, true, false])
    expect(lines[1][0]).toContain('Pay rent')
  })
})
