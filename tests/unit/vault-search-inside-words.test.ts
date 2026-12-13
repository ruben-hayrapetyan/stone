/**
 * The vault search finds its query wherever the note holds it, inside a word too (PROGRESS.md decision 444). A plain
 * search took its notes from the word index, which finds a word by its start or by a word one letter off, so `talo`
 * found nothing in a note about a catalog, nor `+` in one about C++, though the note held them and Replace all,
 * which reads every note, would have changed them there: the list and the replace disagreed. A temporary vault.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Vault } from '../../src/main/vault/store'

let root: string
let vault: Vault

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-search-inside-'))
  fs.mkdirSync(path.join(root, 'Shop'))
  fs.writeFileSync(path.join(root, 'Shop', 'Catalog.md'), '# Catalog\n\nThe catalog lists C++ books and a+b sets.\n')
  fs.writeFileSync(path.join(root, 'Talks.md'), '# Talks\n\nA talk on talons.\n')
  fs.writeFileSync(path.join(root, 'Other.md'), '# Other\n\nNothing here.\n')
  vault = new Vault()
  await vault.open(root)
})

afterEach(async () => {
  await vault.close()
  fs.rmSync(root, { recursive: true, force: true })
})

/** The matched text of each row, per note that holds a match. */
async function found(query: string, options = {}): Promise<Record<string, string[]>> {
  const hits = await vault.search(query, options)
  const holding = hits.filter((hit) => hit.count > 0)
  return Object.fromEntries(holding.map((hit) => [hit.relPath, hit.matches.map((m) => m.matched)]))
}

describe('a plain search for text inside a word (decision 444)', () => {
  it('finds the notes that hold it', async () => {
    expect(await found('talo')).toEqual({ 'Shop/Catalog.md': ['talo', 'talo'], 'Talks.md': ['talo'] })
  })

  it('finds a symbol that stands inside words', async () => {
    expect(await found('+')).toEqual({ 'Shop/Catalog.md': ['+', '+', '+'] })
  })

  it('lists the notes that Replace all would change', async () => {
    const plan = await vault.replacePlan('talo', 'TALO')
    expect(plan).toEqual({ notes: Object.keys(await found('talo')).length, replacements: 3 })
  })

  it('still lists the notes the word index ranks first, before those found only inside words', async () => {
    const hits = await vault.search('talk')
    expect(hits.map((hit) => hit.relPath)).toEqual(['Talks.md'])
    fs.writeFileSync(path.join(root, 'Sidewalk.md'), '# Sidewalk\n\nSmalltalk on the sidewalk.\n')
    await vault.reindex()
    expect((await vault.search('talk')).map((hit) => hit.relPath)).toEqual(['Talks.md', 'Sidewalk.md'])
  })

  it('keeps to a whole word when asked, and to the folder a path: names', async () => {
    expect(await found('talo', { wholeWord: true })).toEqual({})
    expect(await found('path:Shop talo')).toEqual({ 'Shop/Catalog.md': ['talo', 'talo'] })
  })
})
