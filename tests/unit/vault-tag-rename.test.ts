/**
 * Renaming a tag across the vault rewrites the tags and nothing else (PROGRESS.md decision 215). A temporary vault.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Vault } from '../../src/main/vault/store'

const GARDEN = '---\nsummary: plan the garden, then dig\ntags: [garden]\n---\n\nAbout the #garden.\n\n```css\n#garden { color: green }\n```\n'

let root: string
let vault: Vault

const read = (relPath: string): string => fs.readFileSync(path.join(root, relPath), 'utf8')

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-tag-rename-'))
  fs.writeFileSync(path.join(root, 'Garden.md'), GARDEN)
  fs.writeFileSync(path.join(root, 'Listed.md'), '---\ntags:\n  - "#three"\n---\n\nBody.\n')
  fs.writeFileSync(path.join(root, 'Inline.md'), 'Body #three.\n')
  vault = new Vault()
  await vault.open(root)
})

afterEach(async () => {
  await vault.close()
  fs.rmSync(root, { recursive: true, force: true })
})

describe('renaming a tag across the vault (decision 215)', () => {
  it('leaves the rest of the frontmatter and the code alone', async () => {
    expect(await vault.renameTag('garden', 'yard')).toEqual({ notes: 1 })
    expect(read('Garden.md')).toBe(GARDEN.replace('[garden]', '[yard]').replace('the #garden.', 'the #yard.'))
  })

  it('counts a frontmatter tag written with # as the same tag, and renames it', async () => {
    expect(vault.tagCounts()).toContainEqual({ tag: 'three', count: 2 })
    expect(await vault.renameTag('three', 'four')).toEqual({ notes: 2 })
    expect(read('Listed.md')).toBe('---\ntags:\n  - "#four"\n---\n\nBody.\n')
    expect(read('Inline.md')).toBe('Body #four.\n')
  })
})
