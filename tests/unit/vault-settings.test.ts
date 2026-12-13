import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let folder = ''
vi.mock('electron', () => ({ app: { getPath: () => path.join(folder, 'user-data') } }))

/** A stand-in for chokidar's watcher, so a test says exactly which events it reports. */
interface FakeWatcher {
  root: string
  handlers: Map<string, (...args: unknown[]) => void>
  on: (event: string, handler: (...args: unknown[]) => void) => FakeWatcher
}
const fake = vi.hoisted(() => ({ watchers: [] as FakeWatcher[] }))
vi.mock('chokidar', () => ({
  default: {
    watch: (root: string): FakeWatcher => {
      const watcher: FakeWatcher = {
        root,
        handlers: new Map(),
        on(event, handler) {
          watcher.handlers.set(event, handler)
          return watcher
        }
      }
      fake.watchers.push(watcher)
      return watcher
    }
  }
}))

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

  it('reads around comments and a trailing comma, as in the app’s own file, and keeps the values when adding to it (decision 162)', async () => {
    fs.mkdirSync(path.join(vault, '.stone'))
    fs.writeFileSync(vaultSettings.vaultSettingsFile(vault), '{\n  // where new notes go\n  "inboxFolder": "Projects",\n}\n')
    expect(await vaultSettings.readVaultSettings(vault)).toEqual({ values: { inboxFolder: 'Projects' }, problem: null })
    await vaultSettings.saveSettingsFor(vault, { favorites: ['Alpha.md'] })
    expect(readJson(vaultSettings.vaultSettingsFile(vault))).toEqual({ inboxFolder: 'Projects', favorites: ['Alpha.md'] })
  })

  it('reads and keeps a file that starts with a byte-order mark, as older Windows Notepad writes (decision 285)', async () => {
    fs.mkdirSync(path.join(vault, '.stone'))
    fs.writeFileSync(vaultSettings.vaultSettingsFile(vault), '\uFEFF{"inboxFolder": "Inbox"}')
    expect((await vaultSettings.readVaultSettings(vault)).values).toEqual({ inboxFolder: 'Inbox' })
    await vaultSettings.saveSettingsFor(vault, { favorites: ['Alpha.md'] })
    expect(readJson(vaultSettings.vaultSettingsFile(vault))).toEqual({ inboxFolder: 'Inbox', favorites: ['Alpha.md'] })
  })

  it('takes a field typed into key by key, as the settings dialog saves it, and keeps the last key (decision 469)', async () => {
    fs.mkdirSync(path.join(vault, '.stone'))
    fs.writeFileSync(vaultSettings.vaultSettingsFile(vault), '{"inboxFolder": "Inbox", "favorites": ["Alpha.md"]}')
    const typed = ['J', 'Jo', 'Jou', 'Jour', 'Journ', 'Journa', 'Journal']
    const saves = typed.map((inboxFolder) => vaultSettings.saveSettingsFor(vault, { inboxFolder }))
    const results = await Promise.allSettled(saves)
    expect(results.filter((result) => result.status === 'rejected')).toEqual([])
    expect(readJson(vaultSettings.vaultSettingsFile(vault))).toEqual({ inboxFolder: 'Journal', favorites: ['Alpha.md'] })
    expect((await saves.at(-1)!).inboxFolder).toBe('Journal')
  })

  it('keeps both of two changes to different keys made at once (decision 469)', async () => {
    await Promise.all([
      vaultSettings.saveSettingsFor(vault, { favorites: ['Alpha.md'] }),
      vaultSettings.saveSettingsFor(vault, { savedViews: [] }),
      vaultSettings.saveSettingsFor(vault, { favorites: ['Alpha.md', 'Beta.md'] })
    ])
    expect(readJson(vaultSettings.vaultSettingsFile(vault))).toEqual({ favorites: ['Alpha.md', 'Beta.md'] })
  })

  it('will not overwrite a file it cannot read, and says which file it is', async () => {
    fs.mkdirSync(path.join(vault, '.stone'))
    fs.writeFileSync(vaultSettings.vaultSettingsFile(vault), '{"inboxFolder": ')
    await expect(vaultSettings.saveSettingsFor(vault, { favorites: ['Alpha.md'] })).rejects.toThrow(/^The vault’s settings.json can’t be read .*won’t overwrite it/)
    expect(fs.readFileSync(vaultSettings.vaultSettingsFile(vault), 'utf8')).toBe('{"inboxFolder": ')
  })
})

describe('watchVaultSettings', () => {
  const report = (event: string, at: string): void => {
    fake.watchers.at(-1)!.handlers.get('all')!(event, at)
  }

  beforeEach(() => {
    fake.watchers.length = 0
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('reads the settings again when the watcher reports their file', () => {
    const changed = vi.fn()
    vaultSettings.watchVaultSettings(vault, changed)
    report('add', vaultSettings.vaultSettingsFile(vault))
    expect(changed).toHaveBeenCalledWith(vault)
  })

  it('looks again a second after a .stone folder appears, since chokidar never reports a file written just after its folder', () => {
    const changed = vi.fn()
    vaultSettings.watchVaultSettings(vault, changed)
    fs.mkdirSync(path.join(vault, '.stone'))
    report('addDir', path.join(vault, '.stone'))
    fs.writeFileSync(vaultSettings.vaultSettingsFile(vault), '{"inboxFolder": "Inbox"}')
    expect(changed).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1000)
    expect(changed).toHaveBeenCalledTimes(1)
    expect(changed).toHaveBeenCalledWith(vault)
  })

  it('finds nothing to read on that second look when the new .stone folder holds no settings file, as when a snapshot made it', () => {
    const changed = vi.fn()
    vaultSettings.watchVaultSettings(vault, changed)
    fs.mkdirSync(path.join(vault, '.stone', 'snapshots'), { recursive: true })
    report('addDir', path.join(vault, '.stone'))
    vi.advanceTimersByTime(5000)
    expect(changed).not.toHaveBeenCalled()
  })

  it('takes no second look for any other folder', () => {
    const changed = vi.fn()
    vaultSettings.watchVaultSettings(vault, changed)
    report('addDir', path.join(vault, 'Notes'))
    vi.advanceTimersByTime(5000)
    expect(changed).not.toHaveBeenCalled()
  })

  it('watches each vault once', () => {
    vaultSettings.watchVaultSettings(vault, vi.fn())
    vaultSettings.watchVaultSettings(vault, vi.fn())
    expect(fake.watchers.map((watcher) => watcher.root)).toEqual([vault])
  })
})
