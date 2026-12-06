import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let folder = ''
vi.mock('electron', () => ({ app: { getPath: () => path.join(folder, 'user-data') } }))

type VaultSettingsModule = typeof import('../../src/main/vault-settings')
let vaultSettings: VaultSettingsModule
let vault = ''

const readJson = (file: string): Record<string, unknown> => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {})

beforeEach(async () => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-vault-settings-'))
  fs.mkdirSync(path.join(folder, 'user-data'))
  vault = path.join(folder, 'vault')
  fs.mkdirSync(vault)
  vi.resetModules()
  vaultSettings = await import('../../src/main/vault-settings')
})

afterEach(() => {
  fs.rmSync(folder, { recursive: true, force: true })
})

describe('saveSettingsFor', () => {
  it('starts the vault’s settings file, and its .stone folder, for the first favourite', async () => {
    const saved = await vaultSettings.saveSettingsFor(vault, { favorites: ['Alpha.md'] })
    expect(saved.favorites).toEqual(['Alpha.md'])
    expect(readJson(vaultSettings.vaultSettingsFile(vault))).toEqual({ favorites: ['Alpha.md'] })
    expect(readJson(path.join(folder, 'user-data', 'settings.json')).favorites ?? []).toEqual([])
  })

  it('keeps what the vault’s file already says when adding to it', async () => {
    fs.mkdirSync(path.join(vault, '.stone'))
    fs.writeFileSync(vaultSettings.vaultSettingsFile(vault), '{"inboxFolder": "Inbox"}')
    await vaultSettings.saveSettingsFor(vault, { favorites: ['Alpha.md'] })
    expect(readJson(vaultSettings.vaultSettingsFile(vault))).toEqual({ inboxFolder: 'Inbox', favorites: ['Alpha.md'] })
  })
})
