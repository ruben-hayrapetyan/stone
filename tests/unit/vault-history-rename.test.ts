/**
 * A note's versions go with it when it is renamed or moved (PROGRESS.md decision 160), as VS Code's local history
 * follows a renamed file. They were kept under a hash of the note's path, so a rename started its history over and
 * the old versions could no longer be reached. A temporary vault.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { carryHistory, listBackups, listSnapshots, readBackup, writeBackup, writeSnapshot } from '../../src/main/vault/fs'
import { Vault } from '../../src/main/vault/store'

let root: string
let vault: Vault

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-history-'))
  fs.mkdirSync(path.join(root, 'Projects'))
  fs.writeFileSync(path.join(root, 'Projects', 'Plan.md'), 'first')
  vault = new Vault()
  await vault.open(root)
  await vault.saveNote('Projects/Plan.md', 'second')
  await vault.saveNote('Projects/Plan.md', 'third')
})

afterEach(async () => {
  await vault.close()
  fs.rmSync(root, { recursive: true, force: true })
})

/** The texts of a note's earlier versions, newest first, from the snapshots and from the backups. */
async function history(relPath: string): Promise<{ snapshots: (string | null)[]; backups: (string | null)[] }> {
  const snapshots = await Promise.all((await vault.snapshots(relPath)).map((s) => vault.snapshot(relPath, s.id)))
  const backups = await Promise.all((await vault.backups(relPath)).map((b) => vault.backup(relPath, b.id)))
  return { snapshots, backups }
}

const before = { snapshots: ['second', 'first'], backups: ['second', 'first'] }
const none = { snapshots: [], backups: [] }

describe('a note’s versions', () => {
  it('are there before it moves', async () => {
    expect(await history('Projects/Plan.md')).toEqual(before)
  })

  it('go with it when it is renamed', async () => {
    expect(await vault.renameNote('Projects/Plan.md', 'Roadmap')).toEqual({ relPath: 'Projects/Roadmap.md' })
    expect(await history('Projects/Roadmap.md')).toEqual(before)
    expect(await history('Projects/Plan.md')).toEqual(none)
  })

  it('go with it when it is moved to another folder', async () => {
    expect(await vault.moveNote('Projects/Plan.md', '')).toEqual({ relPath: 'Plan.md' })
    expect(await history('Plan.md')).toEqual(before)
  })

  it('go with it when its folder is renamed', async () => {
    expect(await vault.renameFolder('Projects', 'Work')).toEqual({ relPath: 'Work' })
    expect(await history('Work/Plan.md')).toEqual(before)
  })

  it('join those a deleted note of its new name left, keeping both', async () => {
    fs.writeFileSync(path.join(root, 'Projects', 'Old.md'), 'old one')
    await vault.reindex()
    await vault.saveNote('Projects/Old.md', 'old two')
    await vault.deleteNote('Projects/Old.md')
    await vault.renameNote('Projects/Plan.md', 'Old')
    const joined = await history('Projects/Old.md')
    expect(joined.backups.sort()).toEqual(['first', 'old one', 'second'])
  })
})

describe('carrying versions onto a name that has some of the same moment', () => {
  it('keeps both backups, numbering the one carried, and the snapshot already there', async () => {
    await writeSnapshot(root, 'A.md', 'from A', 5)
    await writeBackup(root, 'A.md', 'from A', 5)
    await writeSnapshot(root, 'B.md', 'from B', 5)
    await writeBackup(root, 'B.md', 'from B', 5)
    await carryHistory(root, new Map([['A.md', 'B.md'], ['B.md', 'B.md']]))
    const backups = await listBackups(root, 'B.md')
    expect(await Promise.all(backups.map((b) => readBackup(root, 'B.md', b.id)))).toEqual(expect.arrayContaining(['from A', 'from B']))
    expect(backups.map((b) => b.id).sort()).toEqual(['5', '5-2'])
    expect((await listSnapshots(root, 'B.md')).map((s) => s.id)).toEqual(['5'])
    expect(await listBackups(root, 'A.md')).toEqual([])
  })
})
