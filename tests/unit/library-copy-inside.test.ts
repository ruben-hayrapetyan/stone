/**
 * A document the library copies into the vault stays inside it (PROGRESS.md decision 447). A library folder in copy
 * mode, or a document imported from the library, is copied into the attachments folder, which a vault's own settings
 * can name, and it was written wherever the name led: `../Outside` made a folder beside the vault and filled it. A
 * temporary folder holding a vault.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getPath: () => os.tmpdir() } }))

const { importDocument } = await import('../../src/main/library')

let root: string
let vault: string
let document: string

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-library-copy-'))
  vault = path.join(root, 'Vault')
  fs.mkdirSync(vault)
  document = path.join(root, 'paper.pdf')
  fs.writeFileSync(document, '%PDF')
})

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

describe('a document copied in from the library (decision 447)', () => {
  it('is refused when the attachments folder is named outside the vault, and nothing is made there', async () => {
    await expect(importDocument(vault, '../Outside', document)).rejects.toThrow(/outside the vault/)
    expect(fs.readdirSync(root).sort()).toEqual(['Vault', 'paper.pdf'])
  })

  it('still goes to an attachments folder inside the vault', async () => {
    expect(await importDocument(vault, 'Files/Papers', document)).toEqual({ relPath: 'Files/Papers/paper.pdf' })
    expect(fs.readFileSync(path.join(vault, 'Files', 'Papers', 'paper.pdf'), 'utf8')).toBe('%PDF')
  })
})
