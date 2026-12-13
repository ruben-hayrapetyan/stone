/**
 * Renaming a note from the palette with the tree hidden, where the rename is asked in a dialog (PROGRESS.md decision
 * 474). The tree's name box and the note's title say a taken name is taken and keep asking (decision 44); the dialog
 * renamed at once, so a name another note had gave this one that name with " 2" after it, without a word.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Gamma.md': '# Gamma\n\ng\n', 'Delta.md': '# Delta\n\nd\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

// Stone writes a Welcome note into a vault it opens for the first time.
const names = (): string[] =>
  fs
    .readdirSync(vault)
    .filter((name) => name.endsWith('.md') && name !== 'Welcome.md')
    .sort()

/** Types over the dialog's field once it has the focus. */
async function answer(text: string): Promise<void> {
  const focused = (): unknown => ok(dir, 'eval', `!!document.activeElement?.closest('.modal--prompt')`).value
  await until(focused, (inside) => inside === true)
  ok(dir, 'press', 'Mod+A')
  ok(dir, 'type', `${text}\\n`)
}

describe('renaming a note in the dialog, the tree hidden (decision 474)', () => {
  it('says a taken name is taken, keeps asking with it there, and renames to a free one', async () => {
    ok(dir, 'call', 'openNote', '"Gamma.md"')
    await until(() => ok(dir, 'state', 'activeRelPath').activeRelPath, (open) => open === 'Gamma.md')
    ok(dir, 'call', 'toggleSidebar')
    ok(dir, 'run', 'rename-note')
    expect(ok(dir, 'state').textRequest).toMatchObject({ title: 'Rename note', value: 'Gamma' })
    await answer('Delta')
    expect(ok(dir, 'state').textRequest).toMatchObject({ value: 'Delta' })
    expect(ok(dir, 'text', 'css=.modal--prompt').text).toMatch(/already a note called “Delta”/)
    expect(names()).toEqual(['Delta.md', 'Gamma.md'])
    await answer('Epsilon')
    await until(names, (now) => now.join() === 'Delta.md,Epsilon.md', 8000)
    expect(ok(dir, 'state').textRequest).toBeNull()
    expect(fs.readFileSync(path.join(vault, 'Epsilon.md'), 'utf8')).toContain('g')
  })

  it('leaves the note alone when its own name is kept', async () => {
    ok(dir, 'run', 'rename-note')
    await answer('Epsilon')
    expect(ok(dir, 'state').textRequest).toBeNull()
    expect(names()).toEqual(['Delta.md', 'Epsilon.md'])
  })
})

describe('renaming a note in the dialog, the tree filtered (decision 474)', () => {
  it('says a taken name is taken there too', async () => {
    ok(dir, 'call', 'toggleSidebar')
    ok(dir, 'type', 'Delta', '--into', 'css=[aria-label="Search notes"]')
    ok(dir, 'run', 'rename-note')
    expect(ok(dir, 'state').textRequest).toMatchObject({ title: 'Rename note', value: 'Epsilon' })
    await answer('Delta')
    expect(ok(dir, 'state').textRequest).toMatchObject({ value: 'Delta' })
    expect(ok(dir, 'text', 'css=.modal--prompt').text).toMatch(/already a note called “Delta”/)
    ok(dir, 'press', 'Escape')
    expect(names()).toEqual(['Delta.md', 'Epsilon.md'])
  })
})
