/**
 * A clipped task with line breaks is one task (PROGRESS.md decision 351). A selection often spans lines; the task
 * took the first, its `!high` and `#work` went unread, and the other lines fell out of the list as loose text. The
 * task is posted to Stone's own clipper on this machine, as the bookmarklet posts it.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until } from './ctl'

const { dir, vault } = newSession()
// A port of its own, so the settings scenario's clipper on the default one cannot answer.
const port = 46_000 + Math.floor(Math.random() * 2000)
const token = 'scenario-token'

beforeAll(() => {
  const settings = { clipperEnabled: true, clipperPort: port, clipperToken: token }
  ok(dir, 'launch', '--vault', vault, '--settings', JSON.stringify(settings))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('a clipped task with line breaks (decision 351)', () => {
  it('is one task, with its priority and tag read', async () => {
    const running = (): boolean =>
      (ok(dir, 'eval', 'window.stone.clipper.status()').value as { running: boolean }).running
    await until(running, (yes) => yes, 15_000)
    const response = await fetch(`http://127.0.0.1:${port}/task`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Stone-Token': token },
      body: JSON.stringify({ text: 'Read the\nreport !high\r\n#work' })
    })
    const { relPath } = (await response.json()) as { relPath: string }
    const tasks = fs.readFileSync(path.join(vault, relPath), 'utf8')
    expect(tasks.split('\n').filter((line) => line.trim() !== '' && !line.startsWith('#'))).toEqual([
      '- [ ] Read the report !high #work'
    ])
  })
})
