/**
 * A clip named with a `/` or a `:` keeps its words apart (PROGRESS.md decision 601, the third audit's import-clip 25).
 * `AC/DC – Wikipedia` was written as `ACDC – Wikipedia.md` and `Either/or: a guide` as `Eitheror a guide.md`.
 */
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

async function clippedAs(title: string): Promise<string> {
  const running = (): boolean =>
    (ok(dir, 'eval', 'window.stone.clipper.status()').value as { running: boolean }).running
  await until(running, (yes) => yes, 15_000)
  const response = await fetch(`http://127.0.0.1:${port}/clip`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Stone-Token': token },
    body: JSON.stringify({ title, url: 'https://example.invalid/page', html: '<p>Words.</p>' })
  })
  const { relPath } = (await response.json()) as { relPath: string }
  return relPath.slice(relPath.lastIndexOf('/') + 1)
}

describe('a clip’s name (third audit, import-clip 25)', () => {
  it('has a hyphen for a / or : between two words, and leaves one beside a space out', async () => {
    expect(await clippedAs('AC/DC – Wikipedia')).toBe('AC-DC – Wikipedia.md')
    expect(await clippedAs('Either/or: a guide')).toBe('Either-or a guide.md')
  })
})
