/**
 * An imported folder keeps its folders, and leaves its hidden ones out (PROGRESS.md decision 342). Every note went
 * into the import's destination itself, so `Projects/Website.md` and `Archive/Website.md` came in as `Website` and
 * `Website 2`; and a vault's `.trash` and `.obsidian` came in with it, deleted notes and plugin files included.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const from = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-import-folders-'))
const notion = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-import-notion-dot-'))
const HASH = '0123456789abcdef0123456789abcdef'

beforeAll(() => {
  writeVault(from, {
    'Home.md': '# Home\n',
    'Projects/Website.md': 'The new site.\n',
    'Archive/Website.md': 'The old site.\n',
    '.trash/Deleted.md': 'Gone.\n',
    '.obsidian/plugins/tidy/README.md': 'A plugin.\n',
    '.obsidian/icon.png': 'icon'
  })
  writeVault(notion, {
    [`Home ${HASH}.md`]: [
      '# Home',
      '',
      `See [.NET migration](.NET%20migration%20${HASH}.md).`,
      '',
      '| Page | Status |',
      '| --- | --- |',
      `| [Budget](Budget%20${HASH}.md) | Doing |`,
      ''
    ].join('\n'),
    [`.NET migration ${HASH}.md`]: `# .NET migration\n\nMove the services.\n`,
    [`Budget ${HASH}.md`]: '# Budget\n\nTen pounds.\n',
    [`.NET migration ${HASH}/Steps ${HASH}.md`]: '# Steps\n\nOne by one.\n'
  })
  writeVault(vault, { 'Home.md': '# Home\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(from, { recursive: true, force: true })
  fs.rmSync(notion, { recursive: true, force: true })
})

const imported = (relPath: string): string => fs.readFileSync(path.join(vault, 'Imported', relPath), 'utf8')

describe('an imported folder (decision 342)', () => {
  it('keeps its folders, and leaves its hidden ones out', () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(from))
    const result = ok(dir, 'eval', "window.stone.importer.run('markdown', 'Imported')").value as { imported: number }
    expect(result.imported).toBe(3)
    expect(imported('Projects/Website.md')).toBe('The new site.\n')
    expect(imported('Archive/Website.md')).toBe('The old site.\n')
    expect(imported('Home.md')).toBe('# Home\n')
    expect(fs.readdirSync(path.join(vault, 'Imported')).sort()).toEqual(['Archive', 'Home.md', 'Projects'])
    expect(fs.existsSync(path.join(vault, 'Attachments', 'icon.png'))).toBe(false)
  })
})

describe('a Notion export holding a page whose title starts with a dot (third audit, import 2)', () => {
  it('brings the page in, with its subpages, since Notion has no hidden folders of its own', () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(notion))
    const result = ok(dir, 'eval', "window.stone.importer.run('notion', 'FromNotion')").value as { imported: number }
    expect(result.imported).toBe(4)
    const inNotion = (relPath: string): string => fs.readFileSync(path.join(vault, 'FromNotion', relPath), 'utf8')
    expect(inNotion('.NET migration.md')).toContain('Move the services.')
    // The folder of its subpages without the dot, which would hide it in the vault.
    expect(inNotion('NET migration/Steps.md')).toContain('One by one.')
  })

  it('writes a link in a table with its pipe escaped, so the row keeps its two cells (third audit, import 5)', () => {
    const home = fs.readFileSync(path.join(vault, 'FromNotion', 'Home.md'), 'utf8')
    expect(home).toContain('| [[FromNotion/Budget\\|Budget]] | Doing |')
  })
})

describe('a folder of pages not saved as UTF-8 (third audit, import 3)', () => {
  it('comes in with its letters: a page by the charset it names, a text file by its byte order mark', () => {
    const legacy = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-import-legacy-'))
    const page = '<html><head><meta charset="windows-1252"></head><body><p>Café crème</p></body></html>'
    fs.writeFileSync(path.join(legacy, 'Latin.html'), Buffer.from(page, 'latin1'))
    const notepad = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('Naïve résumé', 'utf16le')])
    // A markdown note Notepad saved as UTF-16; a `.txt` in a markdown folder is a file (decision 569).
    fs.writeFileSync(path.join(legacy, 'Windows note.md'), notepad)
    try {
      ok(dir, 'dialogs', '--answer', JSON.stringify(legacy))
      ok(dir, 'eval', "window.stone.importer.run('markdown', 'Legacy')")
      const read = (name: string): string => fs.readFileSync(path.join(vault, 'Legacy', name), 'utf8')
      expect(read('Latin.md')).toContain('Café crème')
      expect(read('Windows note.md')).toContain('Naïve résumé')
    } finally {
      fs.rmSync(legacy, { recursive: true, force: true })
    }
  })
})
