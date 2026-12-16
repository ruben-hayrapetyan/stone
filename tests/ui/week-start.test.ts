/**
 * "Week starts on Monday" moves where "this week" and "next week" fall in a task, the one place Stone reads a week
 * (PROGRESS.md decision 676, the fourth audit's settings-keys 16). Nothing read the setting: its switch said it
 * affected a month grid and a week view that went with the calendar, and tasks always took Monday. The task is posted
 * to Stone's own clipper, as the bookmarklet posts it.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, freePort, newSession, ok, until } from './ctl'

const { dir, vault } = newSession()
let port = 0
const token = 'scenario-token'

/** The local date `days` from today's week start, the week starting on `first` (0 is Sunday). */
function fromWeekStart(first: 0 | 1, days: number): string {
  const today = new Date()
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() - first + 7) % 7))
  const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + days)
  return [day.getFullYear(), day.getMonth() + 1, day.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
}

async function dueOf(text: string): Promise<string> {
  const response = await fetch(`http://127.0.0.1:${port}/task`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Stone-Token': token },
    body: JSON.stringify({ text })
  })
  const { relPath } = (await response.json()) as { relPath: string }
  const lines = fs.readFileSync(path.join(vault, relPath), 'utf8').split('\n')
  const line = lines.findLast((one) => one.includes(text.split(' ')[0]))
  return /\d{4}-\d{2}-\d{2}/.exec(line ?? '')?.[0] ?? ''
}

beforeAll(async () => {
  port = await freePort()
  const settings = { clipperEnabled: true, clipperPort: port, clipperToken: token, weekStartsOn: 0 }
  ok(dir, 'launch', '--vault', vault, '--settings', JSON.stringify(settings))
  const running = (): boolean =>
    (ok(dir, 'eval', 'window.stone.clipper.status()').value as { running: boolean }).running
  await until(running, (yes) => yes, 15_000)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('the week’s first day in a task (decision 676)', () => {
  it('puts "next week" on the coming Sunday when the week starts on Sunday', async () => {
    expect(await dueOf('Plan next week')).toBe(fromWeekStart(0, 7))
  })

  it('puts it on the coming Monday once the week starts on Monday', async () => {
    ok(dir, 'call', 'updateSettings', '{"weekStartsOn":1}')
    expect(await dueOf('Review next week')).toBe(fromWeekStart(1, 7))
  })
})
