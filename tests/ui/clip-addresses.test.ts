/**
 * A clipped page's links and pictures point where they did on the page (PROGRESS.md decision 339). The bookmarklet
 * sends the page's HTML as written, and the note kept `/docs/start`, which leads nowhere from a note. The clip is
 * posted to Stone's own clipper on this machine, as the bookmarklet posts it.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, freePort, newSession, ok, until } from './ctl'

const { dir, vault } = newSession()
// A port of its own, which the system says is free, as the app starts (decision 607).
let port = 0
const token = 'scenario-token'

beforeAll(async () => {
  port = await freePort()
  const settings = { clipperEnabled: true, clipperPort: port, clipperToken: token }
  ok(dir, 'launch', '--vault', vault, '--settings', JSON.stringify(settings))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('a clipped page (decision 339)', () => {
  it('keeps its links and pictures pointing at the page’s site', async () => {
    const running = (): boolean =>
      (ok(dir, 'eval', 'window.stone.clipper.status()').value as { running: boolean }).running
    await until(running, (yes) => yes, 15_000)
    const html = '<p>See <a href="/docs/start">the start</a>.</p><img src="img/map.png" alt="Map">'
    const response = await fetch(`http://127.0.0.1:${port}/clip`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Stone-Token': token },
      body: JSON.stringify({ title: 'Guide', url: 'https://example.org/guide/intro.html', html })
    })
    const { relPath } = (await response.json()) as { relPath: string }
    const note = fs.readFileSync(path.join(vault, relPath), 'utf8')
    expect(note).toContain('See [the start](https://example.org/docs/start).')
    expect(note).toContain('![Map](https://example.org/guide/img/map.png)')
  })
})
