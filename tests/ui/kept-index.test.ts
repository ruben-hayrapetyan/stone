/**
 * The vault's index is kept between launches (PROGRESS.md decision 696, the fourth audit's long-sessions 9). A
 * relaunch takes each note whose text is the one kept from the file in the settings folder, and reads afresh the
 * notes changed, added or deleted while Stone was closed.
 *
 * The kept file is changed by hand here, a title in it that no note has, to show that a relaunch read it.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const keptFolder = path.join(dir, 'user-data', 'index-cache')

const titles = (): Record<string, string> => {
  const notes = ok(dir, 'state', 'notes').notes as { relPath: string; title: string }[]
  return Object.fromEntries(notes.map((note) => [note.relPath, note.title]))
}
const found = (word: string): string[] => {
  const query = `stone.search.query(${JSON.stringify(word)}, {})`
  return ok(dir, 'eval', `${query}.then((hits) => hits.map((hit) => hit.relPath).sort())`).value as string[]
}

beforeAll(async () => {
  writeVault(vault, {
    'Kept.md': '# Kept\n\nquartz\n',
    'Changed.md': '# Changed\n\ncedar\n',
    'Gone.md': '# Gone\n\nember\n'
  })
  ok(dir, 'launch', '--vault', vault)
  await until(titles, (notes) => notes['Kept.md'] === 'Kept', 20_000)
  ctl(dir, 'quit')
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('a vault opened again after a quit (decision 696)', () => {
  it('is kept in the settings folder when Stone quits', () => {
    const files = fs.readdirSync(keptFolder).filter((name) => name.endsWith('.json'))
    expect(files).toHaveLength(1)
    const kept = JSON.parse(fs.readFileSync(path.join(keptFolder, files[0]), 'utf8'))
    expect(Object.keys(kept.notes).sort()).toEqual(expect.arrayContaining(['Changed.md', 'Gone.md', 'Kept.md']))
  })

  it('takes a note as kept, and reads afresh those changed, added and deleted while Stone was closed', async () => {
    const [name] = fs.readdirSync(keptFolder).filter((file) => file.endsWith('.json'))
    const file = path.join(keptFolder, name)
    const kept = JSON.parse(fs.readFileSync(file, 'utf8'))
    kept.notes['Kept.md'].meta.title = 'Title from the kept index'
    fs.writeFileSync(file, JSON.stringify(kept))
    fs.writeFileSync(path.join(vault, 'Changed.md'), '# Changed again\n\nwillow\n')
    fs.rmSync(path.join(vault, 'Gone.md'))
    fs.writeFileSync(path.join(vault, 'New.md'), '# New\n\nfalcon\n')

    ok(dir, 'launch', '--vault', vault, '--no-build')
    await until(titles, (notes) => 'New.md' in notes, 20_000)
    expect(titles()).toMatchObject({
      'Kept.md': 'Title from the kept index',
      'Changed.md': 'Changed again',
      'New.md': 'New'
    })
    expect('Gone.md' in titles()).toBe(false)
    expect(found('quartz')).toEqual(['Kept.md'])
    expect(found('willow')).toEqual(['Changed.md'])
    expect(found('cedar')).toEqual([])
    expect(found('ember')).toEqual([])
    expect(found('falcon')).toEqual(['New.md'])
  })
})
