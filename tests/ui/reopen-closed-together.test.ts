/**
 * Tabs closed together come back with ⌘⇧T as they stood (PROGRESS.md decision 666, the fourth audit's tabs-windows
 * 13). After "Close to the right" on the second of five tabs, three ⌘⇧T gave 01, 02, 03, 05, 04: each came back to
 * its old place in a strip still too short for it.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const NOTES = ['01', '02', '03', '04', '05'].map((n) => `Many/Note ${n}.md`)

interface Pane { tabs: { relPath: string }[] }
const strip = (): string[] => (ok(dir, 'state', 'panes').panes as Pane[])[0].tabs.map((tab) => tab.relPath)

beforeAll(async () => {
  writeVault(vault, Object.fromEntries(NOTES.map((relPath) => [relPath, `# ${relPath}\n`])))
  ok(dir, 'launch', '--vault', vault)
  for (const relPath of NOTES) ok(dir, 'call', 'openNote', JSON.stringify(relPath), '{"newTab":true}')
  await until(strip, (tabs) => tabs.length === NOTES.length)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('tabs closed together, then reopened (decision 666)', () => {
  it('come back in the order they stood', async () => {
    ok(dir, 'click', 'css=[data-tab] >> text=Note 02', '--right')
    ok(dir, 'click', 'text=Close to the right')
    await until(strip, (tabs) => tabs.length === 2)
    for (let n = 0; n < 3; n++) ok(dir, 'press', 'Mod+Shift+T')
    expect(await until(strip, (tabs) => tabs.length === NOTES.length).catch(strip)).toEqual(NOTES)
  })
})
