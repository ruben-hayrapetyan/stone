/**
 * A two-key shortcut whose first key opens a dialog runs, as ⌘K's pairs do (PROGRESS.md decision 633, the fourth
 * audit's settings-keys 7). ⌘P ⌘J bound to Open the trash opened Go to file and dropped the ⌘J, because a dialog
 * holds the keys and the dialog was the one ⌘P had just opened; ⌘N ⌘J left New note open the same way. When no
 * dialog was open at the first key, what is open at the second is the first key's, and the pair takes over from it.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Home.md': '# Home\n' })
  const keybindings = { 'view-trash': ['Mod+P Mod+J'], 'view-canvas': ['Mod+N Mod+J'] }
  ok(dir, 'launch', '--vault', vault, '--settings', JSON.stringify({ keybindings }))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const dialogs = (): string[] =>
  ok(dir, 'eval', `[...document.querySelectorAll('[role="dialog"]')].map((d) => d.getAttribute('aria-label') ?? '')`)
    .value as string[]
const view = (): string => ok(dir, 'state', 'view').view as string

async function inTheNote(): Promise<void> {
  if (dialogs().length > 0) ok(dir, 'press', 'Escape')
  await until(dialogs, (open) => open.length === 0)
  ok(dir, 'run', 'view-notes')
  ok(dir, 'call', 'openNote', JSON.stringify('Home.md'), '{"keep":true}')
  await until(view, (now) => now === 'notes')
  ok(dir, 'click', 'css=.panes__pane[data-active="true"] .cm-content')
}

describe('a pair whose first key opens a dialog (decision 633)', () => {
  it('runs after ⌘P, and closes Go to file', async () => {
    await inTheNote()
    ok(dir, 'press', 'Mod+P')
    ok(dir, 'press', 'Mod+J')
    await until(view, (now) => now === 'trash', 3000)
    expect(dialogs()).toEqual([])
  })

  it('runs after ⌘N, and closes New note without making one', async () => {
    await inTheNote()
    const notes = (ok(dir, 'state', 'notes').notes as unknown[]).length
    ok(dir, 'press', 'Mod+N')
    ok(dir, 'press', 'Mod+J')
    await until(view, (now) => now === 'canvas', 3000)
    expect(dialogs()).toEqual([])
    expect((ok(dir, 'state', 'notes').notes as unknown[]).length).toBe(notes)
  })

  it('still leaves ⌘P alone opening Go to file', async () => {
    await inTheNote()
    ok(dir, 'press', 'Mod+P')
    await until(dialogs, (open) => open.includes('Go to file'))
    ok(dir, 'press', 'Escape')
    await until(dialogs, (open) => open.length === 0)
  })
})
