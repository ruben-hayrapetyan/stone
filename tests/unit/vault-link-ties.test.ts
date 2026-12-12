/**
 * A name two notes share reaches the same note however the vault came to hold them (PROGRESS.md decision 214).
 * The note made later lost every tie until the vault was read again, when the walk's order decided. A
 * temporary vault.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Vault } from '../../src/main/vault/store'

const WITH_ALIAS = '---\ntitle: Weekly plan\naliases: [Plan W]\n---\n\nText.\n'

let root: string
let vault: Vault

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-link-ties-'))
  fs.mkdirSync(path.join(root, 'Dup'))
  fs.writeFileSync(path.join(root, 'Dup', 'Weekly copy.md'), WITH_ALIAS)
  vault = new Vault()
  await vault.open(root)
})

afterEach(async () => {
  await vault.close()
  fs.rmSync(root, { recursive: true, force: true })
})

describe('a name two notes share (decision 214)', () => {
  it('reaches the note whose path comes first, even when that note was made after the vault was read', async () => {
    await vault.createNote('Dup', 'Weekly', WITH_ALIAS)
    expect(vault.resolveLink('Plan W')).toBe('Dup/Weekly.md')
    expect(vault.resolveLink('Weekly plan')).toBe('Dup/Weekly.md')
  })

  it('reaches the same note after the vault is read again', async () => {
    await vault.createNote('Dup', 'Weekly', WITH_ALIAS)
    const fresh = new Vault()
    await fresh.open(root)
    try {
      expect(fresh.resolveLink('Plan W')).toBe(vault.resolveLink('Plan W'))
    } finally {
      await fresh.close()
    }
  })
})
