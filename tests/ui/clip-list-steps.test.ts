/**
 * A clipped page's list keeps each step's code in the step (PROGRESS.md decision 360). A list item's later blocks came
 * in outside it, so a page of steps lost the code under each step from its list. The clip is posted to Stone's own
 * clipper on this machine, as the bookmarklet posts it.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until } from './ctl'

const { dir, vault } = newSession()
// A port of its own, so the settings scenario's clipper on the default one cannot answer.
const port = 48_000 + Math.floor(Math.random() * 2000)
const token = 'scenario-token'

beforeAll(() => {
  const settings = { clipperEnabled: true, clipperPort: port, clipperToken: token }
  ok(dir, 'launch', '--vault', vault, '--settings', JSON.stringify(settings))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('a clipped page’s steps (decision 360)', () => {
  it('keep each step’s code in the step', async () => {
    const running = (): boolean =>
      (ok(dir, 'eval', 'window.stone.clipper.status()').value as { running: boolean }).running
    await until(running, (yes) => yes, 15_000)
    const html = '<ol><li><p>Install</p><pre><code>npm i stone</code></pre></li><li><p>Run</p></li></ol>'
    const response = await fetch(`http://127.0.0.1:${port}/clip`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Stone-Token': token },
      body: JSON.stringify({ title: 'Setup', url: 'https://docs.example.org/setup', html })
    })
    const { relPath } = (await response.json()) as { relPath: string }
    const note = fs.readFileSync(path.join(vault, relPath), 'utf8')
    expect(note).toContain('1. Install\n\n   ```\n   npm i stone\n   ```\n\n2. Run')
  })
})
