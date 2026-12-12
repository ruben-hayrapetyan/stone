/**
 * A clipped page's picture that loads late comes in as the picture (PROGRESS.md decision 362). A page below the fold
 * still shows a placeholder, its real address waiting in `data-src`, and the clip took the placeholder. The clip is
 * posted to Stone's own clipper on this machine, as the bookmarklet posts it.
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

describe('a clipped page’s picture that loads late (decision 362)', () => {
  it('is the picture the page loads later', async () => {
    const running = (): boolean =>
      (ok(dir, 'eval', 'window.stone.clipper.status()').value as { running: boolean }).running
    await until(running, (yes) => yes, 15_000)
    const placeholder = 'data:image/gif;base64,R0lGODlhAQABAAAAACw='
    const html = `<p>The coast.</p><img src="${placeholder}" data-src="/photos/beach.jpg" alt="Beach">`
    const response = await fetch(`http://127.0.0.1:${port}/clip`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Stone-Token': token },
      body: JSON.stringify({ title: 'Coast', url: 'https://news.example.org/coast', html })
    })
    const { relPath } = (await response.json()) as { relPath: string }
    const note = fs.readFileSync(path.join(vault, relPath), 'utf8')
    expect(note).toContain('![Beach](https://news.example.org/photos/beach.jpg)')
  })
})
