import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let folder = ''
vi.mock('electron', () => ({ app: { getPath: () => path.join(folder, 'user-data') } }))

/** A stand-in for chokidar's watcher, so a test says exactly which events it reports. */
interface FakeWatcher {
  root: string
  options: { ignored: (candidate: string) => boolean }
  handlers: Map<string, (...args: unknown[]) => void>
  on: (event: string, handler: (...args: unknown[]) => void) => FakeWatcher
  closed: boolean
  close: () => Promise<void>
}
const fake = vi.hoisted(() => ({ watchers: [] as FakeWatcher[] }))
vi.mock('chokidar', () => ({
  default: {
    watch: (root: string, options: FakeWatcher['options']): FakeWatcher => {
      const watcher: FakeWatcher = {
        root,
        options,
        handlers: new Map(),
        on(event, handler) {
          watcher.handlers.set(event, handler)
          return watcher
        },
        closed: false,
        close() {
          watcher.closed = true
          return Promise.resolve()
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

describe('watchStoneFiles', () => {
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

  const listen = (): { settings: ReturnType<typeof vi.fn>; comments: ReturnType<typeof vi.fn> } => {
    const heard = { settings: vi.fn(), comments: vi.fn() }
    vaultSettings.watchStoneFiles(vault, heard)
    return heard
  }
  const commentsFile = (): string => path.join(vault, '.stone', 'comments.json')

  it('reads the settings again when the watcher reports their file', () => {
    const heard = listen()
    report('add', vaultSettings.vaultSettingsFile(vault))
    expect(heard.settings).toHaveBeenCalledWith(vault)
    expect(heard.comments).not.toHaveBeenCalled()
  })

  it('reads the comments again when the watcher reports their file, as a sync changed them (decision 472)', () => {
    const heard = listen()
    report('change', commentsFile())
    expect(heard.comments).toHaveBeenCalledWith(vault)
    expect(heard.settings).not.toHaveBeenCalled()
  })

  it('watches the settings and comments files in .stone, and nothing else there (decision 472)', () => {
    listen()
    const { ignored } = fake.watchers.at(-1)!.options
    expect(ignored(vaultSettings.vaultSettingsFile(vault))).toBe(false)
    expect(ignored(commentsFile())).toBe(false)
    expect(ignored(path.join(vault, '.stone'))).toBe(false)
    expect(ignored(path.join(vault, '.stone', 'snapshots'))).toBe(true)
    expect(ignored(path.join(vault, 'Notes'))).toBe(true)
  })

  it('looks again for comments a second after a .stone folder appears, as for the settings (decision 472)', () => {
    const heard = listen()
    fs.mkdirSync(path.join(vault, '.stone'))
    report('addDir', path.join(vault, '.stone'))
    fs.writeFileSync(commentsFile(), '[]')
    vi.advanceTimersByTime(1000)
    expect(heard.comments).toHaveBeenCalledTimes(1)
    expect(heard.settings).not.toHaveBeenCalled()
  })

  it('looks again a second after a .stone folder appears, since chokidar never reports a file written just after its folder', () => {
    const heard = listen()
    fs.mkdirSync(path.join(vault, '.stone'))
    report('addDir', path.join(vault, '.stone'))
    fs.writeFileSync(vaultSettings.vaultSettingsFile(vault), '{"inboxFolder": "Inbox"}')
    expect(heard.settings).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1000)
    expect(heard.settings).toHaveBeenCalledTimes(1)
    expect(heard.settings).toHaveBeenCalledWith(vault)
    expect(heard.comments).not.toHaveBeenCalled()
  })

  it('finds nothing to read on that second look when the new .stone folder holds no settings file, as when a snapshot made it', () => {
    const heard = listen()
    fs.mkdirSync(path.join(vault, '.stone', 'snapshots'), { recursive: true })
    report('addDir', path.join(vault, '.stone'))
    vi.advanceTimersByTime(5000)
    expect(heard.settings).not.toHaveBeenCalled()
    expect(heard.comments).not.toHaveBeenCalled()
  })

  it('takes no second look for any other folder', () => {
    const heard = listen()
    report('addDir', path.join(vault, 'Notes'))
    vi.advanceTimersByTime(5000)
    expect(heard.settings).not.toHaveBeenCalled()
  })

  it('watches each vault once', () => {
    listen()
    listen()
    expect(fake.watchers.map((watcher) => watcher.root)).toEqual([vault])
  })

  it('stops watching a vault no window has open, and watches it afresh when one opens it again (decision 695)', () => {
    listen()
    const other = path.join(folder, 'other')
    vaultSettings.watchStoneFiles(other, { settings: vi.fn(), comments: vi.fn() })
    vaultSettings.watchOnly([other])
    expect(fake.watchers.map((watcher) => watcher.closed)).toEqual([true, false])
    listen()
    expect(fake.watchers.map((watcher) => [watcher.root, watcher.closed])).toEqual([
      [vault, true],
      [other, false],
      [vault, false]
    ])
  })

  it('takes no second look at a vault let go of before the second came (decision 695)', () => {
    const heard = listen()
    fs.mkdirSync(path.join(vault, '.stone'))
    report('addDir', path.join(vault, '.stone'))
    fs.writeFileSync(vaultSettings.vaultSettingsFile(vault), '{}')
    vaultSettings.watchOnly([])
    vi.advanceTimersByTime(1000)
    expect(heard.settings).not.toHaveBeenCalled()
  })
})

describe('a vault’s theme and snippets (decision 637)', () => {
  const other = (): string => {
    const second = path.join(folder, 'vault2')
    fs.mkdirSync(second, { recursive: true })
    return second
  }

  it('are kept for the vault they were chosen in, and not shown in another', async () => {
    await vaultSettings.saveSettingsFor(vault, { activeTheme: 'Themes/Rose.css', cssSnippets: ['Snippets/wide.css'] })
    expect((await vaultSettings.settingsFor(vault)).activeTheme).toBe('Themes/Rose.css')
    const elsewhere = await vaultSettings.settingsFor(other())
    expect(elsewhere.activeTheme).toBeNull()
    expect(elsewhere.cssSnippets).toEqual([])
  })

  it('are written to the app’s settings under the vault, not to the vault’s file', async () => {
    await vaultSettings.saveSettingsFor(vault, { activeTheme: 'Themes/Rose.css' })
    expect(fs.existsSync(vaultSettings.vaultSettingsFile(vault))).toBe(false)
    const app = readJson(path.join(folder, 'user-data', 'settings.json'))
    expect(app.vaultLooks).toEqual({ [vault]: { activeTheme: 'Themes/Rose.css', cssSnippets: [] } })
  })

  it('removed in one vault stay in the other', async () => {
    const second = other()
    await vaultSettings.saveSettingsFor(vault, { cssSnippets: ['Snippets/wide.css'] })
    await vaultSettings.saveSettingsFor(second, { cssSnippets: ['Snippets/wide.css'] })
    await vaultSettings.saveSettingsFor(second, { cssSnippets: [] })
    expect((await vaultSettings.settingsFor(vault)).cssSnippets).toEqual(['Snippets/wide.css'])
  })

  it('chosen app-wide before go to the first vault opened, and to no other', async () => {
    fs.writeFileSync(
      path.join(folder, 'user-data', 'settings.json'),
      JSON.stringify({ activeTheme: 'Themes/Rose.css', cssSnippets: ['Snippets/wide.css'] })
    )
    expect((await vaultSettings.settingsFor(vault)).activeTheme).toBe('Themes/Rose.css')
    expect((await vaultSettings.settingsFor(other())).activeTheme).toBeNull()
    expect((await vaultSettings.settingsFor(vault)).cssSnippets).toEqual(['Snippets/wide.css'])
  })
})
