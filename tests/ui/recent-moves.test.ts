/**
 * A note keeps its place among the recent notes when it is renamed or moved (PROGRESS.md decision 448). The recent
 * notes, which Quick Open and the start page list, are kept by path, and a rename or a move left the old path there,
 * which names nothing, so the note dropped out of both; a folder renamed took all of its notes with it. Open tabs
 * and favourites already followed a move.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Alpha.md': '# Alpha\n', 'Beta.md': '# Beta\n', 'Folder/Gamma.md': '# Gamma\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

/** The recent notes as kept for the vault, most recent first. */
const recent = (): string[] => {
  const key = "Object.keys(localStorage).find((k) => k.startsWith('stone.recentNotes:'))"
  return ok(dir, 'eval', `JSON.parse(localStorage.getItem(${key}))`).value as string[]
}

describe('the recent notes, when one is renamed or moved (decision 448)', () => {
  it('keep each under its new path, in its place', async () => {
    for (const note of ['Alpha.md', 'Folder/Gamma.md', 'Beta.md']) ok(dir, 'call', 'openNote', JSON.stringify(note))
    await until(recent, (list) => list.join() === 'Beta.md,Folder/Gamma.md,Alpha.md')
    ok(dir, 'call', 'renameNote', '"Alpha.md"', '"Alpha renamed"')
    ok(dir, 'call', 'renameFolder', '"Folder"', '"Shelf"')
    await until(recent, (list) => list.join() === 'Beta.md,Shelf/Gamma.md,Alpha renamed.md')
  })
})
