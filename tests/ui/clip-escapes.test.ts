/**
 * A clipped page's text keeps its look (PROGRESS.md decision 507): text that reads `*not bold*` turned to italics,
 * `1. ` at a paragraph's start to a list and `[[x]]` to a link. A backslash now goes only where it would be markup.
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
    body: JSON.stringify({ title, url: 'https://x.com/notes', html })
  })
  const { relPath } = (await response.json()) as { relPath: string }
  return fs.readFileSync(path.join(vault, relPath), 'utf8')
}

describe('a clipped page’s text that reads like markdown (decision 507)', () => {
  it('is escaped where it would be markup, and left where it would not', async () => {
    const html =
      '<p>Text that reads *not bold*, [[not a link]] and ==not marked==.</p><p>1. Not a list</p>' +
      '<p>5 * 3 = 15 and snake_case stay as they are.</p><p><b>Bold</b> is the page’s own.</p>'
    const note = await clipped('Notes', html)
    const body = [
      String.raw`Text that reads \*not bold\*, [\[not a link]] and =\=not marked==.`,
      String.raw`1\. Not a list`,
      '5 * 3 = 15 and snake_case stay as they are.',
      '**Bold** is the page’s own.'
    ]
    expect(note).toContain(body.join('\n\n'))
  })
})
