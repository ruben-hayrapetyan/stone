/**
 * Renaming a folder carries its folder note along without writing over another note (PROGRESS.md decision 279).
 * The folder note's rename took the new name to be the note itself whenever the two names matched but for their
 * case. On a case-sensitive disk, as Linux's are, renaming the folder `proj` to `Proj` renamed `proj/proj.md` onto a
 * different note, `proj/Proj.md`, and that note was gone. A Mac's disk cannot hold the two at once, so this runs
 * where it can. A temporary vault.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Vault } from '../../src/main/vault/store'

function diskIgnoresCase(): boolean {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-case-'))
  fs.writeFileSync(path.join(dir, 'a'), '')
  const ignores = fs.existsSync(path.join(dir, 'A'))
  fs.rmSync(dir, { recursive: true, force: true })
  return ignores
}

let root: string
let vault: Vault

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-folder-case-'))
  vault = new Vault()
})

afterEach(async () => {
  await vault.close()
  fs.rmSync(root, { recursive: true, force: true })
})

describe.skipIf(diskIgnoresCase())('renaming a folder to a name differing only in case (decision 279)', () => {
  it('keeps a note whose name its folder note takes but for the case', async () => {
    fs.mkdirSync(path.join(root, 'proj'))
    fs.writeFileSync(path.join(root, 'proj', 'proj.md'), '# The folder note\n')
    fs.writeFileSync(path.join(root, 'proj', 'Proj.md'), '# Another note\n')
    await vault.open(root)
    await vault.renameFolder('proj', 'Proj')
    expect(fs.readFileSync(path.join(root, 'Proj', 'Proj.md'), 'utf8')).toBe('# Another note\n')
    expect(fs.readFileSync(path.join(root, 'Proj', 'proj.md'), 'utf8')).toBe('# The folder note\n')
  })
})

describe('renaming a folder to a name differing only in case', () => {
  it('renames its folder note with it', async () => {
    fs.mkdirSync(path.join(root, 'proj'))
    fs.writeFileSync(path.join(root, 'proj', 'proj.md'), '# The folder note\n')
    await vault.open(root)
    await vault.renameFolder('proj', 'Proj')
    expect(fs.readdirSync(path.join(root, 'Proj'))).toEqual(['Proj.md'])
  })
})
