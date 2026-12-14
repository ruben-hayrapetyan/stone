/**
 * An import points markdown links between its notes at where those notes went, as it does `[[links]]` (PROGRESS.md
 * decision 558, the third audit's import 7). They were left as written: a daily note's `[site](Projects/Website.md)`
 * opened the vault's own Website, a second import's `[ideas](Ideas.md)` the first import's note,
 * `[setup](Q%26A%3A%20setup.md)` nothing once the note was written as "Q&A setup", and a page's `install.html` a
 * file Stone does not open.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const obsidian = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-import-md-links-'))
const site = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-import-site-'))

beforeAll(() => {
  writeVault(obsidian, {
    'Home.md': '# Home\n\n[ideas](Ideas.md) and [setup](Q%26A%3A%20setup.md)\n',
    'Ideas.md': '# Ideas (imported)\n',
    'Q&A: setup.md': '# Setup\n',
    'Projects/Website.md': '# Website (imported)\n',
    'Daily/2024-01-02.md': '# Day\n\n[site](Projects/Website.md)\n'
  })
  writeVault(site, {
    'index.html': '<html><body><p>Read <a href="guide/install.html">the install guide</a>.</p></body></html>',
    'guide/install.html': '<html><body><h1>Install</h1><p>Steps.</p></body></html>'
  })
  writeVault(vault, { 'Ideas.md': '# Ideas (vault own)\n', 'Projects/Website.md': '# Website (vault own)\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(obsidian, { recursive: true, force: true })
  fs.rmSync(site, { recursive: true, force: true })
})

const note = (relPath: string): string => fs.readFileSync(path.join(vault, relPath), 'utf8')
const active = (): string => ok(dir, 'state', 'activeRelPath').activeRelPath as string

function importFrom(folder: string, destination: string): void {
  ok(dir, 'dialogs', '--answer', JSON.stringify(folder))
  ok(dir, 'eval', `window.stone.importer.run('markdown', '${destination}')`)
}

/** Opens a note, follows its link with these words, and gives the note that opened. */
async function follow(relPath: string, words: string): Promise<string> {
  ok(dir, 'call', 'openNote', JSON.stringify(relPath))
  ok(dir, 'run', 'focus-tree')
  ok(dir, 'click', `css=.note[data-focused="true"] [data-href] >> text=${words}`)
  return until(active, (open) => open !== relPath)
}

describe('markdown links between imported notes (third audit, import 7)', () => {
  it('lead from a folder of notes to where each went, read from the note and then from the export’s root', async () => {
    importFrom(obsidian, 'Imported/Markdown')
    expect(note('Imported/Markdown/Daily/2024-01-02.md')).toContain('[site](/Imported/Markdown/Projects/Website.md)')
    expect(note('Imported/Markdown/Home.md')).toContain('[setup](/Imported/Markdown/Q%26A%20setup.md)')
    const opened = await follow('Imported/Markdown/Daily/2024-01-02.md', 'site')
    expect(opened).toBe('Imported/Markdown/Projects/Website.md')
  })

  it('lead a second import’s notes to its own', () => {
    importFrom(obsidian, 'Imported/Markdown')
    expect(note('Imported/Markdown/Home 2.md')).toContain('[ideas](/Imported/Markdown/Ideas%202.md)')
  })

  it('lead from a folder of pages to the note each page became', async () => {
    importFrom(site, 'Imported/Site')
    expect(note('Imported/Site/index.md')).toContain('[the install guide](/Imported/Site/guide/install.md)')
    expect(await follow('Imported/Site/index.md', 'the install guide')).toBe('Imported/Site/guide/install.md')
  })
})
