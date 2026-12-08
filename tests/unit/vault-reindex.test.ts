import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Vault } from '../../src/main/vault/store'

/**
 * A reindex used to empty the search index, read every file, then fill it again.
 * Anything that added a note while it was reading (the watcher, or a second
 * reindex) made the final fill throw "MiniSearch: duplicate ID", and a folder
 * move that hit that throw skipped refreshing the folders, leaving the old
 * folder in the tree.
 */

let root: string
let vault: Vault

async function openWith(files: Record<string, string>): Promise<void> {
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true })
    fs.writeFileSync(path.join(root, rel), text)
  }
  await vault.open(root)
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-reindex-'))
  vault = new Vault()
})

afterEach(async () => {
  await vault.close()
  fs.rmSync(root, { recursive: true, force: true })
})

describe('reindexing while another reindex is under way', () => {
  it('finishes both, and finds each note once', async () => {
    await openWith({ 'One.md': 'apricot', 'Two.md': 'apricot', 'Deep/Three.md': 'apricot' })
    await expect(Promise.all([vault.reindex(), vault.reindex()])).resolves.toBeDefined()
    const hits = await vault.search('apricot')
    expect(hits.map((hit) => hit.relPath).sort()).toEqual(['Deep/Three.md', 'One.md', 'Two.md'])
  })
})

describe('moving a folder while a reindex is under way', () => {
  it('moves it, and the folder list shows it once, at its new place', async () => {
    // Enough notes that the first reindex is still reading when the move's own one starts.
    const filler = Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`Filler/Note ${i}.md`, `note ${i}`]))
    await openWith({ ...filler, 'Drag/Moving/Inside.md': 'plum', 'Drag/Target/Here.md': 'pear' })
    const [, moved] = await Promise.all([vault.reindex(), vault.movePath('Drag/Moving', 'Drag/Target/Moving')])
    expect(moved).toEqual({ relPath: 'Drag/Target/Moving' })
    expect(vault.folders()).toContain('Drag/Target/Moving')
    expect(vault.folders()).not.toContain('Drag/Moving')
    const hits = await vault.search('plum')
    expect(hits.map((hit) => hit.relPath)).toEqual(['Drag/Target/Moving/Inside.md'])
  })
})

describe('a reindex', () => {
  it('drops a note whose file went away since the last one', async () => {
    await openWith({ 'Stays.md': 'fig', 'Goes.md': 'fig' })
    fs.rmSync(path.join(root, 'Goes.md'))
    await vault.reindex()
    const hits = await vault.search('fig')
    expect(hits.map((hit) => hit.relPath)).toEqual(['Stays.md'])
  })
})
