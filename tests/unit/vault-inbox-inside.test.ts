/**
 * A task added to the inbox stays inside the vault (PROGRESS.md decision 438). The inbox is a folder the settings
 * name, and a vault's own settings file can name it, but the task list was written wherever the name led, so a
 * vault whose settings said `../../Elsewhere` had a web clipper's task make that folder and a `Tasks.md` outside the
 * vault. Every other write the settings steer, a new note, a picture, was already held inside. A temporary folder
 * holding a vault.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Vault } from '../../src/main/vault/store'

let root: string
let vaultDir: string
let vault: Vault

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-inbox-inside-'))
  vaultDir = path.join(root, 'Vault')
  fs.mkdirSync(vaultDir)
  vault = new Vault()
  await vault.open(vaultDir)
})

afterEach(async () => {
  await vault.close()
  fs.rmSync(root, { recursive: true, force: true })
})

describe('a task added to an inbox named outside the vault (decision 438)', () => {
  it('is refused, and nothing is made outside the vault', async () => {
    await expect(vault.appendTask('../Elsewhere', '- [ ] Buy milk')).rejects.toThrow(/outside the vault/)
    expect(fs.readdirSync(root)).toEqual(['Vault'])
  })

  it('still goes to an inbox inside the vault, a nested one too', async () => {
    expect(await vault.appendTask('Notes/Inbox', '- [ ] Buy milk')).toEqual({ relPath: 'Notes/Inbox/Tasks.md' })
    const list = fs.readFileSync(path.join(vaultDir, 'Notes', 'Inbox', 'Tasks.md'), 'utf8')
    expect(list).toBe('# Tasks\n\n- [ ] Buy milk\n')
  })
})
