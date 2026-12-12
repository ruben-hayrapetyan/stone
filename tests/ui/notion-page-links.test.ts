/**
 * A Notion page's links lead to the pages they did, when pages share a name (PROGRESS.md decision 349). Notion lets
 * any number of pages be called "Meeting notes"; the import linked each by name, `[[Meeting notes]]`, which led to
 * one of them, or to the vault's own note so named.
 */
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const exported = path.join(dir, 'export')
const hash = (digit: string): string => digit.repeat(32)
const TRIP = `Trip ${hash('1')}`
const ARCHIVE = `Archive ${hash('2')}`
const meeting = (digit: string): string => `Meeting notes ${hash(digit)}`
const href = (folder: string, page: string): string => `${encodeURIComponent(folder)}/${encodeURIComponent(page)}.md`

beforeAll(() => {
  writeVault(exported, {
    [`${TRIP}.md`]: `# Trip\n\nSee [Meeting notes](${href(TRIP, meeting('3'))}).\n`,
    [`${TRIP}/${meeting('3')}.md`]: '# Meeting notes\n\nOn the trip.\n',
    [`${ARCHIVE}.md`]: `# Archive\n\nSee [Meeting notes](${href(ARCHIVE, meeting('4'))}).\n`,
    [`${ARCHIVE}/${meeting('4')}.md`]: '# Meeting notes\n\nLong ago.\n'
  })
  writeVault(vault, { 'Meeting notes.md': '# Meeting notes\n\nMine.\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const backlinks = (relPath: string): string[] =>
  (ok(dir, 'eval', `window.stone.notes.backlinks(${JSON.stringify(relPath)})`).value as { relPath: string }[]).map(
    (note) => note.relPath
  )

describe('a Notion page’s links to pages that share a name (decision 349)', () => {
  it('lead to the pages they did', async () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(exported))
    ok(dir, 'eval', "window.stone.importer.run('notion', 'Imported')")
    const trip = await until(() => backlinks('Imported/Trip/Meeting notes.md'), (found) => found.length > 0, 15_000)
    expect(trip).toEqual(['Imported/Trip.md'])
    expect(backlinks('Imported/Archive/Meeting notes.md')).toEqual(['Imported/Archive.md'])
    expect(backlinks('Meeting notes.md')).toEqual([])
  })
})
