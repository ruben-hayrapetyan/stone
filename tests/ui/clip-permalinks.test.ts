/**
 * A clipped heading's link to its own place is dropped, its words kept (PROGRESS.md decision 506). A clip of
 * Python's docs read `## Title[¶](https://…#title)` and one of MDN `## [Title](https://…#title)`.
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
    body: JSON.stringify({ title, url: 'https://docs.x.com/guide', html })
  })
  const { relPath } = (await response.json()) as { relPath: string }
  return fs.readFileSync(path.join(vault, relPath), 'utf8')
}

describe('a clipped heading’s link to its own place (decision 506)', () => {
  it('is dropped, its words kept, and a link elsewhere stays', async () => {
    const html =
      '<section id="tuples"><h2>Tuples<a class="headerlink" href="#tuples">&para;</a></h2><p>One.</p></section>' +
      '<h2 id="syntax"><a href="#syntax">Syntax</a></h2><p>Two.</p>' +
      '<h2 id="more">More in <a href="https://x.com/book">the book</a></h2><p>Three.</p>'
    const note = await clipped('Guide', html)
    const headings = ['## Tuples', 'One.', '## Syntax', 'Two.', '## More in [the book](https://x.com/book)', 'Three.']
    expect(note).toContain(headings.join('\n\n'))
  })
})
