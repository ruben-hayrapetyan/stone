/**
 * A clipped page's citations stay links to the page (PROGRESS.md decision 354). Wikipedia writes a citation as a
 * link whose text is `[1]`; it came in as `[[1]](...)`, which Stone reads as a link to a note called "1". The clip
 * is posted to Stone's own clipper on this machine, as the bookmarklet posts it.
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

describe('a clipped page’s citations (decision 354)', () => {
  it('stay links to the page, and name no note', async () => {
    const running = (): boolean =>
      (ok(dir, 'eval', 'window.stone.clipper.status()').value as { running: boolean }).running
    await until(running, (yes) => yes, 15_000)
    const html = '<p>Rome<sup><a href="#cite_note-1">[1]</a></sup> was founded.</p>'
    const response = await fetch(`http://127.0.0.1:${port}/clip`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Stone-Token': token },
      body: JSON.stringify({ title: 'Rome', url: 'https://en.wikipedia.org/wiki/Rome', html })
    })
    const { relPath } = (await response.json()) as { relPath: string }
    const note = fs.readFileSync(path.join(vault, relPath), 'utf8')
    // The citation stays raised, as the page shows it, since decision 372.
    expect(note).toContain('Rome<sup>[\\[1\\]](https://en.wikipedia.org/wiki/Rome#cite_note-1)</sup> was founded.')
    const indexed = (): { links: string[] } | null =>
      ok(dir, 'eval', `window.stone.notes.get(${JSON.stringify(relPath)})`).value as { links: string[] } | null
    expect((await until(indexed, (found) => found !== null, 15_000))?.links).toEqual([])
  })
})
