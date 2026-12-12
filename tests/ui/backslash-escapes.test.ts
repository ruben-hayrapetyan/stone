/**
 * A backslash escape reads as its mark in the editor, and shows its backslash again with the caret on the line
 * (PROGRESS.md decision 301). The editor showed "Escaped \*stars\*" with the backslashes.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const LINE = 'Escaped \\*stars\\* and \\[brackets\\] and a \\# hash.'

beforeAll(() => {
  writeVault(vault, { 'Escapes.md': `${LINE}\n\nEnd.\n` })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

/** The words the first line shows, without the widgets beside it. */
const firstLine = (): string =>
  ok(
    dir,
    'eval',
    "(() => { const line = [...document.querySelectorAll('.note .cm-line')].find((l) => l.textContent.includes('Escaped')); if (!line) return ''; const copy = line.cloneNode(true); copy.querySelectorAll('[contenteditable=false]').forEach((w) => w.remove()); return copy.textContent })()"
  ).value as string

describe('a backslash escape (decision 301)', () => {
  it('reads as its mark while the caret is elsewhere', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Escapes.md'))
    ok(dir, 'run', 'focus-tree')
    expect(await until(firstLine, (text) => text.includes('hash'), 8000)).toBe('Escaped *stars* and [brackets] and a # hash.')
  })

  it('shows its backslash again with the caret on its line', async () => {
    ok(dir, 'run', 'focus-note')
    ok(dir, 'press', 'Mod+Home')
    expect(await until(firstLine, (text) => text.includes('\\'), 5000)).toBe(LINE)
  })
})
