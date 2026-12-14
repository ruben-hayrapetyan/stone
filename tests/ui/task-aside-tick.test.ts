/**
 * A task with an aside in it is ticked from the task list (PROGRESS.md decision 487). The list's tick looked for the
 * task's line with its `%%` aside cut, found none, and said "That task has moved. Reload the note."
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Calls.md': '# Calls\n\n- [ ] Call Sam %%about the deal%%\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const toasts = (): string[] => (ok(dir, 'state', 'toasts').toasts as { message: string }[]).map((t) => t.message)

describe('a task with an aside (decision 487)', () => {
  it('is ticked from the list, its aside kept', async () => {
    const tasks = await until(
      () => ok(dir, 'state', 'tasks').tasks as { relPath: string }[],
      (all) => all.some((task) => task.relPath === 'Calls.md')
    )
    ok(dir, 'call', 'toggleTask', JSON.stringify(tasks.find((task) => task.relPath === 'Calls.md')))
    const read = (): string => fs.readFileSync(path.join(vault, 'Calls.md'), 'utf8')
    const text = await until(read, (now) => now.includes('- [x]') || toasts().length > 0, 8000)
    expect(toasts()).toEqual([])
    // With the day it was done (decision 604).
    const today = new Date().toLocaleDateString('sv')
    expect(text).toBe(`# Calls\n\n- [x] Call Sam %%about the deal%% ✅ ${today}\n`)
  })
})
