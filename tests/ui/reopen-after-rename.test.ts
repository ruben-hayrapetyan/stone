/**
 * Reopen closed tab finds a note renamed or moved after its tab closed (PROGRESS.md decision 461). The closed tab kept
 * the old path, so the note was taken for gone and nothing opened.
 */
import { afterAll, beforeAll, describe, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Home.md': '# Home\n', 'Fleeting.md': '# Fleeting\n', 'Trips/Rome.md': '# Rome\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const active = (): string | null => ok(dir, 'state', 'activeRelPath').activeRelPath as string | null

async function openThenClose(relPath: string): Promise<void> {
  ok(dir, 'call', 'openNote', '"Home.md"')
  ok(dir, 'call', 'openNote', JSON.stringify(relPath))
  await until(active, (open) => open === relPath)
  ok(dir, 'press', 'Mod+W')
  await until(active, (open) => open !== relPath)
}

describe('a tab closed before its note was renamed (decision 461)', () => {
  it('reopens the note under its new name', async () => {
    await openThenClose('Fleeting.md')
    ok(dir, 'call', 'renameNote', '"Fleeting.md"', '"Lasting"')
    ok(dir, 'run', 'reopen-closed-tab')
    await until(active, (open) => open === 'Lasting.md')
  })

  it('reopens the note where it went, its folder renamed in Stone', async () => {
    await openThenClose('Trips/Rome.md')
    ok(dir, 'call', 'renameFolder', '"Trips"', '"Travels"')
    ok(dir, 'run', 'reopen-closed-tab')
    await until(active, (open) => open === 'Travels/Rome.md')
  })
})
