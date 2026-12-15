/**
 * A window opened on a vault shows at once, saying it is reading the vault, and fills in once the notes are read
 * (PROGRESS.md decision 660, the fourth audit's long-sessions 9). It stayed unseen until every note had been read,
 * parsed and indexed: 4.5 s in 5,000 notes, and about 15 s in 20,000.
 */
import { spawn } from 'node:child_process'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { CLI, ctl, newSession, ok, until, writeVault } from './ctl'

const NOTES = 12_000
const { dir, vault } = newSession()

beforeAll(() => {
  const files: Record<string, string> = {}
  for (let i = 0; i < NOTES; i++) {
    const text = `# Note ${i}\n\nSome words about [[Note ${i + 1}]] and #topic${i % 50}.\n\n- [ ] Task ${i}\n`
    files[`Part ${Math.floor(i / 500)}/Note ${i}.md`] = text
  }
  writeVault(vault, files)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const listed = (): number => ok(dir, 'eval', 'stone.notes.list().then((notes) => notes.length)').value

describe('a window opened on a large vault (decision 660)', () => {
  it('shows at once, saying it is reading the vault, while its notes are still being read', async () => {
    const launching = spawn(process.execPath, [CLI, 'launch', '--vault', vault, '--json'], {
      env: { ...process.env, STONE_CTL_DIR: dir },
      stdio: 'ignore'
    })
    const launched = new Promise<number | null>((resolve) => launching.on('exit', resolve))
    await until(() => ctl(dir, 'status').json?.shown === true, (shown) => shown, 60_000)
    expect(listed()).toBeLessThan(NOTES)
    expect(ok(dir, 'eval', 'document.body.innerText').value).toContain('Reading the vault')
    expect(await launched).toBe(0)
    expect(listed()).toBeGreaterThanOrEqual(NOTES)
  }, 180_000)
})
