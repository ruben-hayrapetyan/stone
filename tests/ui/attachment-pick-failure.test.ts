/**
 * Files picked to embed in a note, one of which cannot be added (PROGRESS.md decision 471). A picked file that could
 * not be read stopped the whole pick with no word: the files before it were copied into the attachments folder and
 * never embedded, and those after it were not copied at all. One that could not be saved was left out silently.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const outside = path.join(dir, 'picked')

beforeAll(() => {
  writeVault(vault, { 'Note.md': '# Note\n\nBody.\n' })
  fs.mkdirSync(outside, { recursive: true })
  fs.writeFileSync(path.join(outside, 'first.png'), 'one')
  fs.writeFileSync(path.join(outside, 'locked.png'), 'two')
  fs.chmodSync(path.join(outside, 'locked.png'), 0o000)
  fs.writeFileSync(path.join(outside, 'last.png'), 'three')
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  fs.chmodSync(path.join(outside, 'locked.png'), 0o644)
  ctl(dir, 'quit')
})

const note = (): string => fs.readFileSync(path.join(vault, 'Note.md'), 'utf8')
const toasts = (): string => JSON.stringify(ok(dir, 'state', 'toasts'))

describe('files picked to embed, one of which cannot be read (decision 471)', () => {
  it('embeds the others, and says which one was left out', async () => {
    ok(dir, 'call', 'openNote', '"Note.md"')
    await until(() => ok(dir, 'state', 'activeRelPath').activeRelPath, (open) => open === 'Note.md')
    ok(dir, 'click', 'css=.cm-content')
    ok(dir, 'press', 'Mod+End')
    const picked = ['first.png', 'locked.png', 'last.png'].map((name) => path.join(outside, name))
    ok(dir, 'dialogs', '--answer', JSON.stringify(picked))
    ok(dir, 'run', 'insert-file')
    await until(note, (text) => text.includes('first.png') && text.includes('last.png'), 8000)
    expect(note()).not.toContain('locked.png')
    await until(toasts, (text) => text.includes('locked.png'))
  })
})
