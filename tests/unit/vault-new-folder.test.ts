import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * chokidar reads a new folder before it starts watching it, so a note written between the two is never
 * reported: a sync, a `git pull` or an unzip that makes a folder and fills it at once could leave a note
 * out of the vault until it changed again (PROGRESS.md decision 141). The watcher here is a stand-in that
 * reports only what each test says chokidar reported.
 */

interface FakeWatcher {
  handlers: Map<string, (target: string) => void>
  on: (event: string, handler: (target: string) => void) => FakeWatcher
  close: () => Promise<void>
}
const fake = vi.hoisted(() => ({ watchers: [] as FakeWatcher[] }))
vi.mock('chokidar', () => ({
  default: {
    watch: (): FakeWatcher => {
      const watcher: FakeWatcher = {
        handlers: new Map(),
        on(event, handler) {
          watcher.handlers.set(event, handler)
          return watcher
        },
        close: async () => undefined
      }
      fake.watchers.push(watcher)
      return watcher
    }
  }
}))

const { Vault } = await import('../../src/main/vault/store')

let root: string
let vault: InstanceType<typeof Vault>
let loaded: string[]

beforeEach(async () => {
  fake.watchers.length = 0
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-new-folder-'))
  fs.writeFileSync(path.join(root, 'Welcome.md'), '# Welcome\n')
  vault = new Vault()
  await vault.open(root)
  loaded = []
  vault.on('vault-event', (event: { type: string; note?: { relPath: string } }) => {
    if (event.type === 'note-changed' && event.note) loaded.push(event.note.relPath)
  })
})

afterEach(async () => {
  await vault.close()
  fs.rmSync(root, { recursive: true, force: true })
})

/** Writes files under the vault as another program would, making their folders first. */
function landed(files: string[]): void {
  for (const file of files) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
    fs.writeFileSync(path.join(root, file), `# ${path.basename(file, '.md')}\n`)
  }
}

/** As chokidar does, an event nobody listens for goes nowhere. */
const reported = (event: string, relPath: string): void => fake.watchers.at(-1)!.handlers.get(event)?.(path.join(root, relPath))
const settle = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms))

describe('a folder that appears with notes already in it', () => {
  it('loads a note the watcher never reported, a second after the folder appears', async () => {
    landed(['New/Synced.md'])
    reported('addDir', 'New')
    await settle(600)
    expect(loaded).toEqual([])
    await settle(1000)
    expect(loaded).toEqual(['New/Synced.md'])
    expect(vault.listNotes().map((note) => note.relPath)).toContain('New/Synced.md')
  })

  it('loads the notes in folders inside it too', async () => {
    landed(['Outer/Inner/Deep.md', 'Outer/Top.md'])
    reported('addDir', 'Outer')
    await settle(1600)
    expect(loaded.sort()).toEqual(['Outer/Inner/Deep.md', 'Outer/Top.md'])
  })

  it('loads a note the watcher did report once, not twice', async () => {
    landed(['New/Reported.md'])
    reported('addDir', 'New')
    reported('add', 'New/Reported.md')
    await settle(1600)
    expect(loaded).toEqual(['New/Reported.md'])
  })

  it('passes over the folders a vault skips, as opening the vault does', async () => {
    landed(['New/Kept.md', 'New/node_modules/pkg/README.md', 'New/.git/notes.md'])
    reported('addDir', 'New')
    await settle(1600)
    expect(loaded).toEqual(['New/Kept.md'])
  })

  it('looks no more once the vault is closed', async () => {
    landed(['New/Late.md'])
    reported('addDir', 'New')
    await vault.close()
    await settle(1600)
    expect(loaded).toEqual([])
  })
})
