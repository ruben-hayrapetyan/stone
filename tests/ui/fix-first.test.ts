/**
 * The twelve "fix first" items from the friction log in PROGRESS.md, each
 * driven against the real app. The numbers match that list.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const read = (file: string): string | null => {
  try {
    return fs.readFileSync(file, 'utf8')
  } catch {
    return null
  }
}

describe('1. switching vaults', () => {
  it('saves an unsaved edit into its own vault, and writes nothing into the new one', async () => {
    const other = path.join(dir, 'second-vault')
    writeVault(other, { 'Other.md': '# Other\n' })
    ok(dir, 'click', 'css=.sidebar__list >> text=Welcome')
    ok(dir, 'click', 'css=.cm-content')
    ok(dir, 'press', 'Mod+ArrowDown')
    // Typed and switched at once: well inside the 900 ms autosave delay.
    ok(dir, 'type', '\\nUnsaved line XYZ', '--settle', '0')
    expect(ok(dir, 'doc').dirty).toBe(true)
    ok(dir, 'dialogs', '--answer', JSON.stringify(other))
    expect(ok(dir, 'run', 'open-folder').events.window).toBe('reloaded')

    expect(read(path.join(vault, 'Welcome.md'))).toContain('Unsaved line XYZ')
    expect(fs.existsSync(path.join(other, 'Welcome.md'))).toBe(false)
    expect(ok(dir, 'status').vault).toBe(fs.realpathSync(other))
    // Back to the first vault for the scenarios that follow.
    ok(dir, 'dialogs', '--answer', JSON.stringify(vault))
    ok(dir, 'run', 'open-folder')
    await until(() => ok(dir, 'status').vault, (v) => v === fs.realpathSync(vault))
  })
})
