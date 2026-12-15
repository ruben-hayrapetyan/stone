/**
 * Find, Replace, Bold and the editor's other keys are commands, listed in Settings › Keyboard, and a key given to
 * another command there wins in the note too (PROGRESS.md decision 638, the fourth audit's settings-keys 10; the
 * third audit's tools 7). The palette's "find" listed only Find references, the Edit menu had no Find, and the
 * shortcuts list had no Find, Bold or ⌘D: binding ⌘F to Open the trash showed no clash, and in a note ⌘F still
 * opened the find bar while from the tree it opened the trash.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { IS_MAC, ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Home.md': '# Home\n\nSome text to find.\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
/** The key Mod with a letter, as the list shows it on this platform. */
const modKey = (letter: string): string => (IS_MAC ? `⌘${letter}` : `Ctrl\\+${letter}`)
const FILTER = 'css=[role="dialog"] input[aria-label="Filter commands by name or key"]'
/** The Keyboard list's rows as shown: each command's name, its keys and what is said under it. */
const listed = (): string[] =>
  evalIn(`[...document.querySelectorAll('[role="dialog"] [data-settings-group] .row')]
    .filter((row) => row.checkVisibility()).map((row) => row.innerText.replace(/\\s+/g, ' ').trim())`)
const findBarOpen = (): boolean =>
  evalIn(`document.querySelector('.panes__pane[data-active="true"] .cm-find') !== null`)
const view = (): string => ok(dir, 'state', 'view').view as string
const filterShown = (): boolean =>
  evalIn(`document.querySelector('[aria-label="Filter commands by name or key"]')?.checkVisibility() ?? false`)

async function filterShortcuts(text: string): Promise<string[]> {
  if (!filterShown()) ok(dir, 'run', 'keyboard-shortcuts')
  await until(filterShown, Boolean)
  ok(dir, 'click', FILTER, '--triple')
  ok(dir, 'type', text)
  await new Promise((done) => setTimeout(done, 200))
  return listed()
}

async function inTheNote(): Promise<void> {
  while (evalIn<number>(`document.querySelectorAll('[role="dialog"]').length`) > 0) ok(dir, 'press', 'Escape')
  ok(dir, 'run', 'view-notes')
  ok(dir, 'call', 'openNote', JSON.stringify('Home.md'), '{"keep":true}')
  await until(view, (now) => now === 'notes')
  ok(dir, 'click', 'css=.panes__pane[data-active="true"] .cm-content')
}

describe('the editor’s keys in Settings › Keyboard (decision 638)', () => {
  it('lists Bold, Find and the others with the keys the editor answers', async () => {
    expect((await filterShortcuts('bold')).join('|')).toMatch(new RegExp(`Bold.*${modKey('B')}`))
    expect((await filterShortcuts('find')).join('|')).toMatch(new RegExp(`Find in this note.*${modKey('F')}`))
    expect((await filterShortcuts('cmd d')).join('|')).toMatch(new RegExp(`Add the next match.*${modKey('D')}`))
  })

  it('names the clash when ⌘F is given to another command', async () => {
    ok(dir, 'call', 'updateSettings', JSON.stringify({ keybindings: { 'view-trash': ['Mod+F'] } }))
    const rows = await filterShortcuts('find in this note')
    expect(rows.join('|')).toContain('Also bound to “Open the trash”')
  })
})

describe('a key the user gave away (decision 638)', () => {
  it('runs what it was given to in the note, not the editor’s Find', async () => {
    await inTheNote()
    ok(dir, 'press', 'Mod+F')
    await until(view, (now) => now === 'trash', 3000)
    expect(findBarOpen()).toBe(false)
  })

  it('moves Find to the keys it is given, and the old key no longer opens it', async () => {
    ok(dir, 'call', 'updateSettings', JSON.stringify({ keybindings: { find: ['Mod+Shift+F'] } }))
    await inTheNote()
    ok(dir, 'press', 'Mod+F')
    await new Promise((done) => setTimeout(done, 300))
    expect(findBarOpen()).toBe(false)
    ok(dir, 'press', 'Mod+Shift+F')
    await until(findBarOpen, Boolean, 3000)
  })
})

describe('Find in the Edit menu (decision 638)', () => {
  it('is there with its key', () => {
    const items = ok(dir, 'menu').items as { path: string }[]
    const wanted = ['Edit > Find in this note', 'Edit > Replace in this note']
    expect(items.map((item) => item.path)).toEqual(expect.arrayContaining(wanted))
  })
})
