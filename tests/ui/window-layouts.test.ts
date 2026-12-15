/**
 * Two windows on one vault: the one closed last leaves its tabs and splits to come back (PROGRESS.md decision 624, the
 * fourth audit's tabs-windows 2). A second window that opened the vault and a note wrote its one tab over the first
 * window's two splits; the first wrote its layout only when that changed, so after the second closed and Stone quit,
 * the vault came back with the second window's one tab.
 */
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'A.md': '# A\n', 'B.md': '# B\n', 'C.md': '# C\n', 'Home.md': '# Home\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
/** Each split's tabs in the window driven, or none while a window is closing. */
const tabs = (): string[][] =>
  ((ctl(dir, 'state', 'panes').json?.panes ?? []) as { tabs: { relPath: string }[] }[]).map((pane) =>
    pane.tabs.map((t) => t.relPath)
  )
const vaultOpen = (): string | undefined => ctl(dir, 'state', 'vaultPath').json?.vaultPath as string | undefined

describe('two windows on one vault (decision 624)', () => {
  it('bring back the tabs and splits of the window closed last', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('A.md'), '{"keep":true}')
    ok(dir, 'run', 'split')
    ok(dir, 'call', 'openNote', JSON.stringify('B.md'), '{"newTab":true}')
    ok(dir, 'call', 'openNote', JSON.stringify('C.md'), '{"newTab":true}')
    await until(tabs, (open) => open.length === 2 && open[1].length === 3)
    const first = tabs()

    ok(dir, 'run', 'new-window')
    await until(() => evalIn<boolean>("Boolean(document.querySelector('.welcome'))"), Boolean, 15_000)
    ok(dir, 'click', `css=.welcome__recent >> text=${path.basename(vault)}`)
    await until(vaultOpen, (opened) => opened === vault, 15_000)
    ok(dir, 'call', 'openNote', JSON.stringify('Home.md'), '{"keep":true}')
    await until(tabs, (open) => open.flat().includes('Home.md'))
    // The second window's layout is written as it changes, over the first's.
    await new Promise((done) => setTimeout(done, 500))

    ctl(dir, 'eval', 'setTimeout(() => window.close(), 50)')
    // Back in the first window, the one with two splits.
    await until(tabs, (open) => open.length === 2, 15_000)
    ctl(dir, 'quit')
    ok(dir, 'launch', '--vault', vault, '--no-build')
    await until(tabs, (open) => open.flat().length > 0, 15_000)
    expect(tabs()).toEqual(first)
  })
})
