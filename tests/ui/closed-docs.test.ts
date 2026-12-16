/**
 * A note closed is let go of: its text no longer stays in the window for the window's life (PROGRESS.md decision
 * 694, the fourth audit's long-sessions 14). After opening and closing three large notes the window held 9.7 million
 * characters of text no tab showed, each read again on every change made to it outside. A note closed before its
 * last typing was saved is still saved.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const held = (): string[] => Object.keys(ok(dir, 'state', 'docs').docs ?? {}).sort()

beforeAll(() => {
  writeVault(vault, { 'One.md': '# One\n', 'Two.md': '# Two\n', 'Three.md': '# Three\n' })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'run', 'close-all-tabs')
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('a note closed (decision 694)', () => {
  it('is no longer held, while the notes still open are', async () => {
    for (const name of ['One.md', 'Two.md', 'Three.md']) {
      ok(dir, 'call', 'openNote', JSON.stringify(name), '{"keep":true}')
    }
    expect(held()).toEqual(['One.md', 'Three.md', 'Two.md'])
    ok(dir, 'run', 'close-tab')
    ok(dir, 'run', 'close-tab')
    expect(await until(held, (paths) => paths.length === 1).catch(held)).toEqual(['One.md'])
    ok(dir, 'run', 'close-all-tabs')
    expect(await until(held, (paths) => paths.length === 0).catch(held)).toEqual([])
  })

  it('is still saved when closed before its last typing was', async () => {
    ok(dir, 'call', 'openNote', '"Two.md"', '{"keep":true}')
    ok(dir, 'run', 'focus-note')
    ok(dir, 'press', 'Mod+End')
    ok(dir, 'type', 'typed at the end')
    ok(dir, 'run', 'close-tab')
    const onDisk = (): string => readFileSync(join(vault, 'Two.md'), 'utf8')
    expect(await until(onDisk, (text) => text.includes('typed')).catch(onDisk)).toContain('typed at the end')
    expect(await until(held, (paths) => paths.length === 0).catch(held)).toEqual([])
  })
})
