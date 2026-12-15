import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Vault } from '../../src/main/vault/store'

/**
 * Each save sent every window to read the whole vault again: in 5,000 notes 5.1 MB of notes and 2.6 MB of tasks,
 * 120 ms of the main process after each pause in typing (PROGRESS.md decision 659, the fourth audit's long-sessions
 * 7). A window now asks for what changed since its last read.
 */

let root: string
let vault: Vault

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-changes-'))
  fs.writeFileSync(path.join(root, 'Home.md'), '# Home\n\n- [ ] Water the plants\n')
  fs.writeFileSync(path.join(root, 'Plans.md'), '# Plans\n\n- [ ] Book the train\n- [x] Pack\n')
  fs.writeFileSync(path.join(root, 'Other.md'), 'Plain words.\n')
  vault = new Vault()
  await vault.open(root)
})

afterEach(async () => {
  await vault.close()
  fs.rmSync(root, { recursive: true, force: true })
})

const paths = (notes: { relPath: string }[]): string[] => notes.map((note) => note.relPath).sort()

describe('what changed in the vault since a window last read it (decision 659)', () => {
  it('is the whole vault for a window that has not read it', () => {
    const first = vault.changesSince(null)
    expect(first.whole).toBe(true)
    expect(paths(first.notes)).toEqual(['Home.md', 'Other.md', 'Plans.md'])
    expect(first.tasks.map((task) => task.text)).toEqual(['Water the plants', 'Book the train', 'Pack'])
  })

  it('is the note saved and its tasks, after a save', async () => {
    const { version } = vault.changesSince(null)
    await vault.saveNote('Plans.md', '# Plans\n\n- [ ] Book the train\n- [ ] Buy a map\n')
    const changes = vault.changesSince(version)
    expect(changes.whole).toBe(false)
    expect(paths(changes.notes)).toEqual(['Plans.md'])
    expect(changes.tasks.map((task) => task.text)).toEqual(['Book the train', 'Buy a map'])
    expect(changes.gone).toEqual([])
    expect(vault.changesSince(changes.version)).toMatchObject({ whole: false, notes: [], tasks: [], gone: [] })
  })

  it('names a note deleted', async () => {
    const { version } = vault.changesSince(null)
    await vault.deleteNote('Other.md')
    expect(vault.changesSince(version)).toMatchObject({ whole: false, notes: [], gone: ['Other.md'] })
  })

  it('is the whole vault again once the vault is read afresh, as when another vault is opened', async () => {
    const { version } = vault.changesSince(null)
    const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-changes-'))
    fs.writeFileSync(path.join(elsewhere, 'Only.md'), 'Only note.\n')
    await vault.open(elsewhere)
    const changes = vault.changesSince(version)
    expect(changes.whole).toBe(true)
    expect(paths(changes.notes)).toEqual(['Only.md'])
    fs.rmSync(elsewhere, { recursive: true, force: true })
  })
})
