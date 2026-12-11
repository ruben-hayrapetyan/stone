import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Vault } from '../../src/main/vault/store'

/**
 * A note added outside Stone, by a sync engine or another editor, appears in
 * the vault. It did not when the vault was kept under a folder named like one
 * Stone passes over inside a vault, `node_modules` or a name ending in `.tmp`:
 * the watcher tested every folder of the full path (PROGRESS.md decision 128).
 */

let root: string
let vault: Vault

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-watch-'))
  vault = new Vault()
})

afterEach(async () => {
  await vault.close()
  fs.rmSync(root, { recursive: true, force: true })
})

/** Opens a vault at `folder` under the test's root, then writes a note into it as another program would. */
async function addedOutside(folder: string): Promise<boolean> {
  const vaultPath = path.join(root, folder)
  fs.mkdirSync(vaultPath, { recursive: true })
  await vault.open(vaultPath)
  // The watcher reads the folder once before it reports changes.
  await new Promise((done) => setTimeout(done, 400))
  const seen = new Promise<boolean>((done) => {
    const timer = setTimeout(() => done(false), 5000)
    vault.on('vault-event', (event: { type: string; note?: { relPath: string } }) => {
      if (event.type === 'note-changed' && event.note?.relPath === 'Synced.md') {
        clearTimeout(timer)
        done(true)
      }
    })
  })
  fs.writeFileSync(path.join(vaultPath, 'Synced.md'), 'from another machine\n')
  return seen
}

describe('a note added outside Stone', () => {
  it('appears in a vault kept in an ordinary folder', async () => {
    expect(await addedOutside('Documents/Vault')).toBe(true)
  }, 10_000)

  it('appears in a vault kept under a folder whose name ends in .tmp', async () => {
    expect(await addedOutside('notes.tmp/Vault')).toBe(true)
  }, 10_000)

  it('appears in a vault kept under a node_modules folder', async () => {
    expect(await addedOutside('node_modules/Vault')).toBe(true)
  }, 10_000)
})

/**
 * The folder list followed only Stone's own changes: a folder made, removed or
 * renamed by another program stayed as it was until a relaunch (decision 163).
 */
describe('folders changed outside Stone', () => {
  async function openWith(folders: string[]): Promise<string> {
    const vaultPath = path.join(root, 'Vault')
    for (const folder of ['', ...folders]) fs.mkdirSync(path.join(vaultPath, folder), { recursive: true })
    fs.writeFileSync(path.join(vaultPath, 'Top.md'), 'top\n')
    await vault.open(vaultPath)
    await new Promise((done) => setTimeout(done, 400))
    return vaultPath
  }

  /** Waits until the vault's folder list passes `test`, and says whether the windows were told. */
  function listed(test: (folders: string[]) => boolean): Promise<boolean> {
    return new Promise((done) => {
      const timer = setTimeout(() => done(false), 5000)
      vault.on('vault-event', (event: { type: string }) => {
        if (event.type === 'folders-changed' && test(vault.folders())) {
          clearTimeout(timer)
          done(true)
        }
      })
    })
  }

  it('lists a folder made outside Stone, empty as it is', async () => {
    const vaultPath = await openWith([])
    const seen = listed((folders) => folders.includes('Made outside'))
    fs.mkdirSync(path.join(vaultPath, 'Made outside'))
    expect(await seen).toBe(true)
  }, 10_000)

  it('drops a folder removed outside Stone, and follows one renamed there', async () => {
    const vaultPath = await openWith(['Gone', 'Projects/Ideas'])
    expect(vault.folders()).toEqual(expect.arrayContaining(['Gone', 'Projects/Ideas']))
    const seen = listed((folders) => !folders.includes('Gone') && !folders.includes('Projects/Ideas') && folders.includes('Projects/Thoughts'))
    fs.rmdirSync(path.join(vaultPath, 'Gone'))
    fs.renameSync(path.join(vaultPath, 'Projects/Ideas'), path.join(vaultPath, 'Projects/Thoughts'))
    expect(await seen).toBe(true)
  }, 10_000)
})
