/**
 * A clipped page's linked picture stays a picture in its link (PROGRESS.md decision 359). A page links a thumbnail to
 * its full size, and 354's escaping of a link's brackets broke the picture's, so the note showed its markdown as text.
 * The clip is posted to Stone's own clipper on this machine, as the bookmarklet posts it.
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

describe('a clipped page’s linked picture (decision 359)', () => {
  it('is a picture inside its link', async () => {
    const running = (): boolean =>
      (ok(dir, 'eval', 'window.stone.clipper.status()').value as { running: boolean }).running
    await until(running, (yes) => yes, 15_000)
    const html = '<p><a href="/big/beach.jpg"><img src="/small/beach.jpg" alt="Beach"></a></p>'
    const response = await fetch(`http://127.0.0.1:${port}/clip`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Stone-Token': token },
      body: JSON.stringify({ title: 'Holiday', url: 'https://photos.example.org/holiday', html })
    })
    const { relPath } = (await response.json()) as { relPath: string }
    const note = fs.readFileSync(path.join(vault, relPath), 'utf8')
    const small = 'https://photos.example.org/small/beach.jpg'
    expect(note).toContain(`[![Beach](${small})](https://photos.example.org/big/beach.jpg)`)
  })
})
