/**
 * A note renamed in one window is followed in another window on the same vault (PROGRESS.md decision 627, the fourth
 * audit's tabs-windows 11). The other window took the old path's removal for a deletion made outside Stone: its tab
 * was struck through, and Save again wrote the old file back beside the renamed one, the links pointing at the new.
 * Each window has its own copy of the vault; Stone's own moves were followed only in the window that made them.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Projects/Plan.md': '# Plan\n\nThe plan.\n',
    'Home.md': '# Home\n\nSee [[Plan]].\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
/** Each split's tabs in the window driven, or none while a window is closing. */
const tabs = (): string[] =>
  ((ctl(dir, 'state', 'panes').json?.panes ?? []) as { tabs: { relPath: string }[] }[]).flatMap((pane) =>
    pane.tabs.map((t) => t.relPath)
  )
const vaultOpen = (): string | undefined => ctl(dir, 'state', 'vaultPath').json?.vaultPath as string | undefined
/** The plan's files on disk, beside the sample notes the vault starts with. */
const plans = (): string[] =>
  fs.readdirSync(path.join(vault, 'Projects')).filter((name) => name.startsWith('Plan')).sort()

describe('a note renamed in another window on the same vault (decision 627)', () => {
  it('is followed here: its tab takes the new name, not deleted, and typing lands in the renamed file', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Projects/Plan.md'), '{"keep":true}')
    ok(dir, 'call', 'openNote', JSON.stringify('Home.md'), '{"newTab":true}')
    await until(tabs, (open) => open.length === 2)

    ok(dir, 'run', 'new-window')
    await until(() => evalIn<boolean>("Boolean(document.querySelector('.welcome'))"), Boolean, 15_000)
    ok(dir, 'click', `css=.welcome__recent >> text=${path.basename(vault)}`)
    await until(vaultOpen, (opened) => opened === vault, 15_000)
    ok(dir, 'call', 'renameNote', JSON.stringify('Projects/Plan.md'), JSON.stringify('Plan Y'))
    await until(plans, (files) => files.join() === 'Plan Y.md', 10_000)
    // Longer than a removal takes to be called a deletion.
    await new Promise((done) => setTimeout(done, 1500))

    ctl(dir, 'eval', 'setTimeout(() => window.close(), 50)')
    await until(tabs, (open) => open.includes('Home.md') && open.length === 2, 15_000)
    expect(tabs()).toEqual(['Projects/Plan Y.md', 'Home.md'])
    const deleted = (): boolean => ok(dir, 'state', 'docs').docs?.['Projects/Plan Y.md']?.deletedOnDisk === true
    expect(deleted()).toBe(false)

    ok(dir, 'click', 'css=[role=tab][data-tip="Projects/Plan Y.md"]')
    await until(() => ok(dir, 'state').activeRelPath, (open) => open === 'Projects/Plan Y.md')
    ok(dir, 'press', 'Mod+End')
    ok(dir, 'type', ' More.')
    const renamed = (): string => fs.readFileSync(path.join(vault, 'Projects/Plan Y.md'), 'utf8')
    await until(renamed, (text) => text.includes('More.'), 10_000)
    await new Promise((done) => setTimeout(done, 800))
    expect(plans()).toEqual(['Plan Y.md'])
  })
})
