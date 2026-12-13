/**
 * A note or folder renamed by its case alone is listed once, by its new name (PROGRESS.md decision 434). On a disk
 * that ignores case, as a Mac's does, the old name still reads the renamed file, so when the watcher reported the
 * old name the vault took it in again: `Chores.md` and `chores.md` were listed side by side, and trashing the ghost
 * trashed the note. A Linux disk keeps the two names apart, so this runs where the slip can happen. A temporary
 * vault.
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

/** What the watcher does when it reports a note's path: read it in again. */
const reported = (relPath: string): Promise<void> =>
  (vault as unknown as { reloadFile(absPath: string): Promise<void> }).reloadFile(path.join(root, relPath))

const listed = (): string[] => vault.listNotes().map((note) => note.relPath).sort()

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-case-renames-'))
  vault = new Vault()
})

afterEach(async () => {
  await vault.close()
  fs.rmSync(root, { recursive: true, force: true })
})

describe.runIf(diskIgnoresCase())('a rename by case alone, on a disk that ignores case (decision 434)', () => {
  it('lists the note once, by its new name, when its old name is reported', async () => {
    fs.writeFileSync(path.join(root, 'Chores.md'), '# Chores\n')
    await vault.open(root)
    await vault.renameNote('Chores.md', 'chores')
    await reported('Chores.md')
    expect(listed()).toEqual(['chores.md'])
  })

  it('lists a renamed folder’s notes once, under its new name, when their old paths are reported', async () => {
    fs.mkdirSync(path.join(root, 'People'))
    fs.writeFileSync(path.join(root, 'People', 'Bob.md'), '# Bob\n')
    await vault.open(root)
    await vault.renameFolder('People', 'people')
    await reported('People/Bob.md')
    expect(listed()).toEqual(['people/Bob.md'])
  })

  it('still takes in a note reported by the name the disk gives it', async () => {
    await vault.open(root)
    fs.writeFileSync(path.join(root, 'New.md'), '# New\n')
    await reported('New.md')
    expect(listed()).toEqual(['New.md'])
  })
})
