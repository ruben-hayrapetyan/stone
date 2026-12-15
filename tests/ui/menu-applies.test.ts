/**
 * The app menu greys what does not apply to what is in front (PROGRESS.md decision 634, the fourth audit's
 * settings-keys 8). No item was ever greyed: with nothing open Save and Export did nothing and said nothing, and with
 * a board in front Pin this tab and Split the editor acted on the note's tab hidden behind it.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Home.md': '# Home\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const offered = (path: string): boolean | undefined =>
  (ok(dir, 'menu').items as { path: string; enabled: boolean }[]).find((item) => item.path === path)?.enabled
const view = (): string => ok(dir, 'state', 'view').view as string

describe('the app menu (decision 634)', () => {
  it('greys a note’s items with no tab open, and keeps Close this tab', async () => {
    ok(dir, 'run', 'close-all-tabs')
    await until(() => offered('File > Export this note as Markdown'), (enabled) => enabled === false)
    expect(offered('File > Save this note')).toBe(false)
    expect(offered('Note > Run the code block at the cursor')).toBe(false)
    expect(offered('File > Close this tab')).toBe(true)
    expect(offered('File > Create a note')).toBe(true)
  })

  it('will not let a greyed item be chosen', () => {
    const chosen = ctl(dir, 'menu', 'File > Export this note as Markdown')
    expect(chosen.code).not.toBe(0)
    expect(chosen.json.error).toContain('greyed out')
  })

  it('offers them again once a note is open', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Home.md'), '{"keep":true}')
    await until(() => offered('File > Export this note as Markdown'), (enabled) => enabled === true)
    expect(offered('File > Pin this tab')).toBe(true)
    expect(offered('View > Split the editor')).toBe(true)
  })

  it('greys the tab’s items with a board in front of the note', async () => {
    ok(dir, 'run', 'view-canvas')
    await until(view, (now) => now === 'canvas')
    await until(() => offered('File > Pin this tab'), (enabled) => enabled === false)
    expect(offered('View > Split the editor')).toBe(false)
    expect(offered('File > Export this note as HTML')).toBe(false)
    expect(offered('View > Show the outline')).toBe(true)
  })
})
