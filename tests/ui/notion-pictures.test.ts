/**
 * A Notion export's pictures come in with the pages that show them (PROGRESS.md decision 340). Each page's
 * picture sits in a folder beside it, often named `Untitled.png`; the import copied every one into the attachments
 * folder under that name, each over the last and over the vault's own, and left the pages' links as they were.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const from = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-notion-pictures-'))
const hash = (n: number): string => String(n).repeat(32)

beforeAll(() => {
  for (const [n, page] of [[1, 'Trip'], [2, 'Garden']] as const) {
    const folder = `${page} ${hash(n)}`
    fs.mkdirSync(path.join(from, folder))
    fs.writeFileSync(path.join(from, folder, 'Untitled.png'), `${page} picture`)
    fs.writeFileSync(path.join(from, `${folder}.md`), `# ${page}\n\n![](${encodeURIComponent(folder)}/Untitled.png)\n`)
  }
  writeVault(vault, { 'Home.md': '# Home\n', 'Attachments/Untitled.png': 'my own picture' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(from, { recursive: true, force: true })
})

/** The file a note's one picture shows, read from the vault's root as Stone reads it. */
function pictureOf(note: string): string {
  const link = /!\[\]\(\/([^)]+)\)/.exec(fs.readFileSync(path.join(vault, 'Imported', note), 'utf8'))
  expect(link).not.toBeNull()
  return fs.readFileSync(path.join(vault, decodeURIComponent(link![1])), 'utf8')
}

describe('a Notion export’s pictures (decision 340)', () => {
  it('come in with the pages that show them, over nothing already in the vault', () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(from))
    const result = ok(dir, 'eval', "window.stone.importer.run('notion', 'Imported')").value as { imported: number }
    expect(result.imported).toBe(2)
    expect(pictureOf('Trip.md')).toBe('Trip picture')
    expect(pictureOf('Garden.md')).toBe('Garden picture')
    expect(fs.readFileSync(path.join(vault, 'Attachments', 'Untitled.png'), 'utf8')).toBe('my own picture')
  })
})
