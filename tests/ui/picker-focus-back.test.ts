/**
 * Closing the theme picker or Recent vaults gives the keys back to the note (PROGRESS.md decision 632, the fourth
 * audit's settings-keys 6). Their fields took the keys with `autoFocus`, before the dialog's focus trap could note
 * where the keys had been, so on closing it had nowhere to give them back: they were left on the page, and what was
 * typed next went nowhere. Settings had the same fault until decision 40.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Home.md': '# Home\n\nText.\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const dialogs = (): number => evalIn(`document.querySelectorAll('[role="dialog"]').length`)
const keysInNote = (): boolean => evalIn(`document.activeElement?.classList.contains('cm-content') ?? false`)
const onDisk = (): string => fs.readFileSync(path.join(vault, 'Home.md'), 'utf8')

async function closedWithEscape(open: () => void, typed: string): Promise<void> {
  ok(dir, 'click', 'css=.panes__pane[data-active="true"] .cm-content')
  ok(dir, 'press', 'Mod+End')
  await until(keysInNote, Boolean)
  open()
  await until(dialogs, (n) => n === 1)
  ok(dir, 'press', 'Escape')
  await until(dialogs, (n) => n === 0)
  await until(keysInNote, Boolean, 3000)
  ok(dir, 'type', typed)
  await until(onDisk, (text) => text.includes(typed), 10_000)
}

describe('closing a picker (decision 632)', () => {
  beforeAll(async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Home.md'), '{"keep":true}')
    await until(() => ok(dir, 'state').activeRelPath, (open) => open === 'Home.md')
  })

  it('gives the keys back to the note after the theme picker', async () => {
    await closedWithEscape(() => ok(dir, 'run', 'choose-theme'), ' after-theme')
  })

  it('gives them back after Recent vaults', async () => {
    await closedWithEscape(() => ok(dir, 'run', 'open-recent-vault'), ' after-recent')
  })
})
