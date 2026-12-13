/**
 * The repeat rules Obsidian Tasks writes are scheduled as it schedules them (PROGRESS.md decision 493). Ticking
 * `🔁 every week on Monday` from the task list moved it on a week with "on Monday" left in its words, and `every week
 * when done` counted from the day it was due rather than the day it was ticked.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    // Due on a Wednesday: the next Monday, where a week on would be Wednesday the 23rd.
    'Home.md': ['# Home', '', '- [ ] water 🔁 every week on Monday 📅 2026-12-16', ''].join('\n'),
    'Body.md': ['# Body', '', '- [ ] stretch 🔁 every week when done 📅 2026-01-05', ''].join('\n')
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

interface Shown {
  text: string
  relPath: string
}
const read = (name: string): string => fs.readFileSync(path.join(vault, name), 'utf8')
const shownTasks = (): Shown[] => ok(dir, 'state', 'tasks').tasks as Shown[]
const dayFromNow = (days: number): string => {
  const at = new Date()
  at.setDate(at.getDate() + days)
  return [at.getFullYear(), at.getMonth() + 1, at.getDate()].map((part) => String(part).padStart(2, '0')).join('-')
}

async function tick(relPath: string): Promise<void> {
  const all = await until(shownTasks, (tasks) => tasks.some((task) => task.relPath === relPath))
  ok(dir, 'call', 'toggleTask', JSON.stringify(all.find((task) => task.relPath === relPath)))
}

describe('a repeat rule Obsidian Tasks writes (decision 493)', () => {
  it('is read whole, its days left out of the task’s words', async () => {
    const tasks = await until(shownTasks, (all) => all.length === 2)
    expect(tasks.map((task) => task.text).sort()).toEqual(['stretch', 'water'])
  })

  it('falls on the next day it names when ticked', async () => {
    await tick('Home.md')
    const text = await until(() => read('Home.md'), (content) => content.includes('- [x]'), 8000)
    expect(text).toContain('- [ ] water 🔁 every week on Monday 📅 2026-12-21')
  })

  it('moves on from the day it was ticked when it says "when done"', async () => {
    await tick('Body.md')
    const text = await until(() => read('Body.md'), (content) => content.includes('- [x]'), 8000)
    expect(text).toContain(`- [ ] stretch 🔁 every week when done 📅 ${dayFromNow(7)}`)
  })
})
