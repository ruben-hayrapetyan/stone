/**
 * A clipped page keeps formatting inside formatting, a link's bold, and its underline, superscripts and subscripts
 * (PROGRESS.md decision 372). Each mark was read alone, so `<b>bold <i>both</i></b>` came in without its italics,
 * and `H<sub>2</sub>O` as "H2O". The clip is posted to Stone's own clipper on this machine, as the bookmarklet
 * posts it.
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

describe('a clipped page’s formatting (decision 372)', () => {
  it('keeps marks inside marks and inside links, and underline, superscripts and subscripts', async () => {
    const running = (): boolean =>
      (ok(dir, 'eval', 'window.stone.clipper.status()').value as { running: boolean }).running
    await until(running, (yes) => yes, 15_000)
    const html =
      '<p><b>Water <i>is</i></b> H<sub>2</sub>O, <u>always</u>, as ' +
      '<a href="https://x.com/w"><b>this</b> page</a> says<sup>1</sup>.</p>'
    const response = await fetch(`http://127.0.0.1:${port}/clip`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Stone-Token': token },
      body: JSON.stringify({ title: 'Water', url: 'https://x.com/water', html })
    })
    const { relPath } = (await response.json()) as { relPath: string }
    const note = fs.readFileSync(path.join(vault, relPath), 'utf8')
    expect(note).toContain(
      '**Water *is*** H<sub>2</sub>O, <u>always</u>, as [**this** page](https://x.com/w) says<sup>1</sup>.'
    )
  })
})
