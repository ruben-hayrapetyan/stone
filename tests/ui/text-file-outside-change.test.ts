/**
 * An open text file shows a change made to it outside Stone, and keeps it (PROGRESS.md decision 457). A code or text
 * file was read once, when its pane opened, so a line added by a sync, a formatter or another editor did not appear,
 * and the next keystroke wrote the file as Stone had it over the change. An open note and, since decision 453, an
 * open canvas already took one in.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { KEYS, ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const file = path.join(vault, 'tool.py')

beforeAll(() => {
  writeVault(vault, { 'Home.md': '# Home\n', 'tool.py': 'x = 1\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const shown = (): string =>
  ok(dir, 'eval', "document.querySelector('.text-file .cm-content')?.innerText ?? ''").value as string

describe('an open text file changed outside Stone (decision 457)', () => {
  it('shows the change', async () => {
    ok(dir, 'call', 'openDocument', JSON.stringify(file))
    await until(shown, (text) => text.includes('x = 1'))
    fs.writeFileSync(file, 'x = 1\nz = 3\n')
    await until(shown, (text) => text.includes('z = 3'), 8000)
  })

  it('keeps it when typing follows', async () => {
    ok(dir, 'click', 'css=.text-file .cm-content')
    ok(dir, 'press', KEYS.docEnd)
    ok(dir, 'type', 'y = 2')
    await until(() => fs.readFileSync(file, 'utf8'), (text) => text.includes('y = 2'), 4000)
    expect(fs.readFileSync(file, 'utf8')).toBe('x = 1\nz = 3\ny = 2')
  })
})
