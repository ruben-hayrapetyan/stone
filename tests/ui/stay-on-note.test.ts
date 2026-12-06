/**
 * Acting on another note leaves the one being read in front (friction log,
 * files 13; PROGRESS.md decision 114). Renaming, moving or duplicating a note
 * from the tree opened it, so tidying the tree took you away from your page.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addNotes, ctl, newSession, ok, until } from './ctl'

const { dir, vault } = newSession()

beforeAll(async () => {
  ok(dir, 'launch', '--vault', vault)
  await addNotes(dir, vault, { 'Reading.md': 'The page I am on.\n', 'Other.md': 'Another page.\n', 'Shelf/Keep.md': 'x\n' })
  ok(dir, 'call', 'openNote', JSON.stringify('Reading.md'), '{"keep":true}')
  await until(() => active(), (relPath) => relPath === 'Reading.md')
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

function active(): string | null {
  return (ok(dir, 'state') as { activeRelPath: string | null }).activeRelPath
}
const known = (): string[] => (ok(dir, 'state', 'notes').notes as { relPath: string }[]).map((note) => note.relPath)

describe('acting on another note', () => {
  it('renames it without opening it', async () => {
    ok(dir, 'call', 'renameNote', JSON.stringify('Other.md'), JSON.stringify('Renamed'))
    await until(known, (notes) => notes.includes('Renamed.md'))
    expect(active()).toBe('Reading.md')
  })

  it('moves it without opening it', async () => {
    ok(dir, 'call', 'moveNote', JSON.stringify('Renamed.md'), JSON.stringify('Shelf'))
    await until(known, (notes) => notes.includes('Shelf/Renamed.md'))
    expect(active()).toBe('Reading.md')
  })

  it('duplicates it without opening the copy', async () => {
    ok(dir, 'call', 'duplicateNote', JSON.stringify('Shelf/Keep.md'))
    await until(known, (notes) => notes.filter((relPath) => relPath.startsWith('Shelf/Keep')).length === 2)
    expect(active()).toBe('Reading.md')
  })
})

describe('acting on the note being read', () => {
  it('keeps it in front under its new name and folder', async () => {
    ok(dir, 'call', 'renameNote', JSON.stringify('Reading.md'), JSON.stringify('Still reading'))
    await until(active, (relPath) => relPath === 'Still reading.md')
    ok(dir, 'call', 'moveNote', JSON.stringify('Still reading.md'), JSON.stringify('Shelf'))
    await until(active, (relPath) => relPath === 'Shelf/Still reading.md')
  })

  it('opens the copy when it is the one duplicated', async () => {
    ok(dir, 'call', 'duplicateNote', JSON.stringify('Shelf/Still reading.md'))
    await until(active, (relPath) => relPath !== null && relPath.startsWith('Shelf/Still reading') && relPath !== 'Shelf/Still reading.md')
  })
})
