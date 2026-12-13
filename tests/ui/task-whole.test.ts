/**
 * A cancelled task is left out of a note's whole (PROGRESS.md decision 492): a note whose tasks are all done but one
 * cancelled read "4/5 tasks" under its title for good.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Chores.md': ['# Chores', '', '- [x] sweep', '- [x] dust', '- [-] paint', '- [x] mop', '- [x] wash', ''].join('\n'),
    'Dropped.md': ['# Dropped', '', '- [-] paint', ''].join('\n')
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const subline = (): string => ok(dir, 'eval', "document.querySelector('.note__subline')?.innerText ?? ''").value as string

describe("a note's whole of tasks (decision 492)", () => {
  it('leaves a cancelled task out, so four done and one cancelled reads 4/4', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Chores.md'))
    expect(await until(subline, (text) => text.includes('tasks'), 5000)).toContain('4/4 tasks')
  })

  it('shows no tasks for a note whose only task is cancelled', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Dropped.md'))
    expect(await until(subline, (text) => text.includes('words'), 5000)).not.toContain('tasks')
  })
})
