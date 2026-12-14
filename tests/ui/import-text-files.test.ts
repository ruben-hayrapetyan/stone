/**
 * A markdown folder's plain text file comes in as a file, as its `.csv` does (PROGRESS.md decision 569, the third
 * audit's import 19). An Obsidian vault's `todo.txt` came in as the note `todo 2.md` beside `todo.md`, its line
 * `# not a heading, a shell comment` a heading, and the link `[todo list](todo.txt)` led nowhere.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const source = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-import-text-'))
const TODO = '# not a heading, a shell comment\nbuy milk\n'

beforeAll(() => {
  writeVault(source, {
    'todo.md': '# Todo\n\nSee the [todo list](todo.txt).\n',
    'todo.txt': TODO
  })
  writeVault(vault, { 'Home.md': '# Home\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(source, { recursive: true, force: true })
})

describe('a markdown folder’s plain text file (third audit, import 19)', () => {
  it('comes in as the file it is, and the link to it leads to it', () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(source))
    const result = ok(dir, 'eval', "window.stone.importer.run('markdown', 'Imported')").value as { imported: number }
    expect(result.imported).toBe(1)
    expect(fs.readdirSync(path.join(vault, 'Imported'))).toEqual(['todo.md'])
    const note = fs.readFileSync(path.join(vault, 'Imported', 'todo.md'), 'utf8')
    const link = /\[todo list\]\(\/?([^)]+)\)/.exec(note)
    expect(link?.[1]).toMatch(/todo\.txt$/)
    expect(fs.readFileSync(path.join(vault, decodeURIComponent(link![1])), 'utf8')).toBe(TODO)
  })
})
