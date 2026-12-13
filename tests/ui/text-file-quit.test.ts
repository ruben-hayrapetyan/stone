/**
 * A text file's typing is saved when Stone quits right after it (PROGRESS.md decision 456). A code or text file open
 * in a pane writes 500 ms after the last keystroke, and on closing its pane, but a quit in that time lost what was
 * typed; a note's typing and a canvas's change were already written before a quit.
 */
import fs from 'node:fs'
import path from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { KEYS, ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const file = path.join(vault, 'tool.py')

beforeAll(() => {
  writeVault(vault, { 'Home.md': '# Home\n', 'tool.py': 'x = 1\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

const shown = (): string =>
  ok(dir, 'eval', "document.querySelector('.text-file .cm-content')?.innerText ?? ''").value as string

describe('a text file typed in and Stone quit at once (decision 456)', () => {
  it('keeps what was typed', async () => {
    ok(dir, 'call', 'openDocument', JSON.stringify(file))
    await until(shown, (text) => text.includes('x = 1'))
    ok(dir, 'click', 'css=.text-file .cm-content')
    ok(dir, 'press', KEYS.docEnd)
    ok(dir, 'type', 'y = 2')
    ctl(dir, 'quit')
    expect(fs.readFileSync(file, 'utf8')).toBe('x = 1\ny = 2')
  })
})
