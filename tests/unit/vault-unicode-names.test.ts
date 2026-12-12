/**
 * A link typed on a Mac reaches a note whose file name holds an accent written apart from its letter (PROGRESS.md
 * decision 282). The vault compared names as written, so `[[café]]` was a link to no note: Problems listed it,
 * the note had no backlink, and following it would make a second café. A temporary vault.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Vault } from '../../src/main/vault/store'

const DECOMPOSED = 'cafe\u0301'

let root: string
let vault: Vault

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-unicode-names-'))
  fs.writeFileSync(path.join(root, `${DECOMPOSED}.md`), 'Recipes for the day.\n')
  fs.writeFileSync(path.join(root, 'Menu.md'), '# Menu\n\nSee [[caf\u00e9]].\n')
  vault = new Vault()
  await vault.open(root)
})

afterEach(async () => {
  await vault.close()
  fs.rmSync(root, { recursive: true, force: true })
})

describe('a link typed composed to a note named decomposed (decision 282)', () => {
  it('resolves, is a backlink, and is no problem', async () => {
    expect(vault.resolveLink('caf\u00e9')).toBe(`${DECOMPOSED}.md`)
    expect(vault.backlinks(`${DECOMPOSED}.md`).map((note) => note.relPath)).toEqual(['Menu.md'])
    expect(vault.problems([]).filter((found) => found.relPath === 'Menu.md')).toEqual([])
  })

  it('is rewritten when the note is renamed', async () => {
    await vault.renameNote(`${DECOMPOSED}.md`, 'Bistro')
    expect(fs.readFileSync(path.join(root, 'Menu.md'), 'utf8')).toBe('# Menu\n\nSee [[Bistro]].\n')
  })
})
