/**
 * An imported folder brings every file beside its notes (PROGRESS.md decision 356). It brought pictures and PDFs
 * alone, so a vault's voice recording, a page's document and a Notion database's table were left behind, and their
 * links led nowhere.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const from = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-import-files-'))
// Notion names a database's table with the hash it gives every page.
const hash = '0123456789abcdef0123456789abcdef'

beforeAll(() => {
  writeVault(from, {
    'Home.md': `![[Recording.m4a]]\n\n[The report](Report.docx)\n\n[Tasks](Tasks%20${hash}.csv)\n`,
    [`Tasks ${hash}.csv`]: 'Name,Done\nPack,Yes\n',
    'Recording.m4a': 'sound bytes',
    'Report.docx': 'document bytes',
    'Board.canvas': '{}'
  })
  writeVault(vault, { 'Welcome.md': '# Welcome\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(from, { recursive: true, force: true })
})

describe('an imported folder’s files (decision 356)', () => {
  it('come in beside its notes, each link leading to its file', () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(from))
    ok(dir, 'eval', "window.stone.importer.run('markdown', 'Imported')")
    const attachments = path.join(vault, 'Attachments')
    expect(fs.readFileSync(path.join(attachments, 'Recording.m4a'), 'utf8')).toBe('sound bytes')
    expect(fs.readFileSync(path.join(attachments, 'Report.docx'), 'utf8')).toBe('document bytes')
    expect(fs.readFileSync(path.join(attachments, 'Tasks.csv'), 'utf8')).toBe('Name,Done\nPack,Yes\n')
    expect(fs.existsSync(path.join(attachments, 'Board.canvas'))).toBe(false)
    const note = fs.readFileSync(path.join(vault, 'Imported', 'Home.md'), 'utf8')
    const links = '[The report](/Attachments/Report.docx)\n\n[Tasks](/Attachments/Tasks.csv)'
    expect(note).toBe(`![[Recording.m4a]]\n\n${links}\n`)
  })
})
