/**
 * A clipped page's film from a video host comes in as the film's address (PROGRESS.md decision 504). The clipper
 * dropped it with the page's other iframes, most of them adverts, so a clipped talk lost its film without a trace.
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

async function clipped(title: string, html: string): Promise<string> {
  const running = (): boolean =>
    (ok(dir, 'eval', 'window.stone.clipper.status()').value as { running: boolean }).running
  await until(running, (yes) => yes, 15_000)
  const response = await fetch(`http://127.0.0.1:${port}/clip`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Stone-Token': token },
    body: JSON.stringify({ title, url: 'https://x.com/talk', html })
  })
  const { relPath } = (await response.json()) as { relPath: string }
  return fs.readFileSync(path.join(vault, relPath), 'utf8')
}

describe('a clipped page’s film (decision 504)', () => {
  it('comes in as the film’s page, and an advert’s frame is still dropped', async () => {
    const html =
      '<p>The talk:</p><iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ?start=30" allowfullscreen></iframe>' +
      '<iframe src="https://ads.example.com/slot"></iframe><p>After.</p>'
    const note = await clipped('Talk', html)
    expect(note).toContain('The talk:\n\nhttps://www.youtube.com/watch?v=dQw4w9WgXcQ&t=30\n\nAfter.')
    expect(note).not.toContain('ads.example.com')
  })
})
