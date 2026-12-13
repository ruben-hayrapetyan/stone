/**
 * Notes made at once, as the web clipper's server makes them for clips that arrive together, are all kept
 * (PROGRESS.md decision 473). A new note's name was chosen by looking for a free one and then writing, so two of one
 * title in one folder both chose the same name and the second was written over the first. A temporary vault.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Vault } from '../../src/main/vault/store'

let root: string
let vault: Vault

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-create-at-once-'))
  vault = new Vault()
  await vault.open(root)
})

afterEach(async () => {
  await vault.close()
  fs.rmSync(root, { recursive: true, force: true })
})

const read = (relPath: string): string => fs.readFileSync(path.join(root, relPath), 'utf8')

describe('notes made at once (decision 473)', () => {
  it('of one title in one folder are each kept, under names of their own', async () => {
    const bodies = ['# Home\n\nFrom the first tab.\n', '# Home\n\nFrom the second tab.\n', '# Home\n\nA third.\n']
    const made = await Promise.all(bodies.map((body) => vault.createNote('Clippings', 'Home', body)))
    const paths = made.map((result) => ('relPath' in result ? result.relPath : result.error))
    expect(new Set(paths).size).toBe(3)
    expect(paths.map(read).sort()).toEqual([...bodies].sort())
  })
})
