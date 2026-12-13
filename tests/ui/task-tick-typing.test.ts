/**
 * A task ticked from the task list straight after typing in its note is ticked, in the note as typed (PROGRESS.md
 * decision 466). The tick was written over the note on disk while the typing still waited, so the typing's save took
 * the tick for a change made outside Stone: the tick went to a conflict copy, with a notice blaming something outside.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, KEYS, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Chores.md': '# Chores\n\n- [ ] alpha\n- [ ] beta\n',
    'Errands.md': '# Errands\n\n- [ ] post\n- [ ] bank\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

type Task = { relPath: string; raw: string }

async function taskIn(relPath: string, text: string): Promise<Task> {
  const all = await until(
    () => ok(dir, 'state', 'tasks').tasks as Task[],
    (tasks) => tasks.some((task) => task.relPath === relPath && task.raw.endsWith(text))
  )
  return all.find((task) => task.relPath === relPath && task.raw.endsWith(text))!
}

async function openAndClick(relPath: string): Promise<void> {
  ok(dir, 'call', 'openNote', JSON.stringify(relPath))
  await until(() => ok(dir, 'state', 'activeRelPath').activeRelPath, (open) => open === relPath)
  ok(dir, 'click', 'css=.cm-content')
}

const read = (name: string): string => fs.readFileSync(path.join(vault, name), 'utf8')
const conflicts = (): string[] => fs.readdirSync(vault).filter((name) => name.includes('(conflict'))

describe('a task ticked from the list straight after typing in its note (decision 466)', () => {
  it('is ticked, the typing kept, and no conflict is made', async () => {
    const beta = await taskIn('Chores.md', 'beta')
    await openAndClick('Chores.md')
    ok(dir, 'press', KEYS.docEnd)
    ok(dir, 'type', 'Typed now')
    ok(dir, 'call', 'toggleTask', JSON.stringify(beta))
    await until(() => read('Chores.md'), (text) => text.includes('- [x] beta') && text.includes('Typed now'), 8000)
    expect(conflicts()).toEqual([])
  })

  it('ticks that task when lines typed above it moved it, and not the one now in its place', async () => {
    const bank = await taskIn('Errands.md', 'bank')
    await openAndClick('Errands.md')
    ok(dir, 'press', KEYS.docStart)
    ok(dir, 'press', 'End')
    ok(dir, 'press', 'Enter')
    ok(dir, 'type', 'Typed above')
    ok(dir, 'call', 'toggleTask', JSON.stringify(bank))
    const text = await until(() => read('Errands.md'), (now) => now.includes('- [x] bank'), 8000)
    expect(text).toContain('- [ ] post')
    expect(text).toContain('Typed above')
    expect(conflicts()).toEqual([])
  })
})
