/**
 * A query of nothing but spaces searches, as in VS Code (PROGRESS.md decision 496): two spaces find every double
 * space, so Replace all can make them one. The vault took such a query as no search. A temporary vault.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Vault } from '../../src/main/vault/store'

let root: string
let vault: Vault

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-search-only-spaces-'))
  fs.writeFileSync(path.join(root, 'Typo.md'), '# Typo\n\nShip  it,  then rest.\n')
  fs.writeFileSync(path.join(root, 'Clean.md'), '# Clean\n\nShip it.\n')
  vault = new Vault()
  await vault.open(root)
})

afterEach(async () => {
  await vault.close()
  fs.rmSync(root, { recursive: true, force: true })
})

describe('a query of nothing but spaces (decision 496)', () => {
  it('finds those spaces', async () => {
    const hits = await vault.search('  ')
    expect(hits.map((hit) => [hit.relPath, hit.count])).toEqual([['Typo.md', 2]])
    expect(hits[0].matches.map((match) => match.matched)).toEqual(['  ', '  '])
  })

  it('replaces them', async () => {
    expect(await vault.replacePlan('  ', ' ')).toEqual({ notes: 1, replacements: 2 })
    await vault.replaceAll('  ', ' ')
    expect(fs.readFileSync(path.join(root, 'Typo.md'), 'utf8')).toBe('# Typo\n\nShip it, then rest.\n')
  })

  it('is still no search when empty', async () => {
    expect(await vault.search('')).toEqual([])
  })
})
