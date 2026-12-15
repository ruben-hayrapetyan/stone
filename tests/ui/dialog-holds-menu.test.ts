/**
 * With a dialog open, the app menu's commands wait as its shortcuts do (PROGRESS.md decision 629, the fourth audit's
 * settings-keys 3). A dialog owns the keyboard, so the page leaves a shortcut alone while one is open; on macOS the
 * window then hands an unhandled ⌘ key to the menu bar, whose items carry the same keys. ⌘W in Settings closed the
 * note's tab behind it, ⌘N opened New note over it, and the menu's items, clicked, acted on what the dialog hid.
 * The commands that manage dialogs, Settings and the palette among them, still run.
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

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const dialogs = (): string[] =>
  evalIn(`[...document.querySelectorAll('[role="dialog"]')].map((d) => d.getAttribute('aria-label') ?? '')`)
const tabs = (): string[] =>
  (ok(dir, 'state', 'panes').panes as { tabs: { relPath: string }[] }[]).flatMap((pane) =>
    pane.tabs.map((t) => t.relPath)
  )

describe('the app menu with a dialog open (decision 629)', () => {
  it('leaves the tab behind Settings open, and opens no dialog over it', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Home.md'), '{"keep":true}')
    await until(tabs, (open) => open.includes('Home.md'))
    ok(dir, 'run', 'settings')
    await until(() => ok(dir, 'state', 'settingsOpen').settingsOpen, Boolean)
    ok(dir, 'menu', 'File > Close this tab')
    ok(dir, 'menu', 'File > Create a note')
    await new Promise((done) => setTimeout(done, 500))
    expect(tabs()).toEqual(['Home.md'])
    expect(ok(dir, 'state', 'settingsOpen').settingsOpen).toBe(true)
    expect(dialogs().length).toBe(1)
  })

  it('runs them again once the dialog is closed', async () => {
    ok(dir, 'press', 'Escape')
    await until(() => ok(dir, 'state', 'settingsOpen').settingsOpen, (open) => !open)
    ok(dir, 'menu', 'File > Close this tab')
    await until(tabs, (open) => open.length === 0)
  })
})
