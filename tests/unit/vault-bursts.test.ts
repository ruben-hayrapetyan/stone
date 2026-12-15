import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Many notes changed at once, as a sync or a branch switch changes them, and a move or a rename in a large vault
 * (PROGRESS.md decision 616, the fourth audit's long-sessions 1 to 3). Every changed note rebuilt the whole link index,
 * so 500 at once rebuilt it 500 times, and a move read every note in the vault again before it answered: tens of
 * seconds in a 5,000-note vault, then a crash. The watcher here is a stand-in that reports what each test says
 * chokidar reported; the link index and the note reads are counted.
 */

interface FakeWatcher {
  handlers: Map<string, (target: string) => void>
  on: (event: string, handler: (target: string) => void) => FakeWatcher
  close: () => Promise<void>
}
const seen = vi.hoisted(() => ({ watchers: [] as FakeWatcher[], indexBuilt: 0, read: [] as string[] }))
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
      seen.watchers.push(watcher)
      return watcher
    }
  }
}))
vi.mock('../../src/shared/link-index', async (original) => {
  const actual = await original<typeof import('../../src/shared/link-index')>()
  return {
    ...actual,
    buildLinkIndex: (...args: Parameters<typeof actual.buildLinkIndex>) => {
      seen.indexBuilt++
      return actual.buildLinkIndex(...args)
    }
  }
})
vi.mock('../../src/main/vault/fs', async (original) => {
  const actual = await original<typeof import('../../src/main/vault/fs')>()
  return {
    ...actual,
    readNote: (absPath: string) => {
      seen.read.push(absPath)
      return actual.readNote(absPath)
    }
  }
})

const { Vault } = await import('../../src/main/vault/store')

let root: string
let vault: InstanceType<typeof Vault>

const write = (relPath: string, text: string): void => {
  fs.mkdirSync(path.dirname(path.join(root, relPath)), { recursive: true })
  fs.writeFileSync(path.join(root, relPath), text)
}
const reported = (event: 'change' | 'unlink', relPath: string): void =>
  seen.watchers.at(-1)!.handlers.get(event)!(path.join(root, relPath))
const readNames = (): string[] => seen.read.map((absPath) => path.relative(root, absPath).split(path.sep).join('/'))
const others = Array.from({ length: 40 }, (_, i) => `Other/N${i}.md`)

async function until(done: () => boolean): Promise<void> {
  const deadline = Date.now() + 5000
  while (!done()) {
    if (Date.now() > deadline) throw new Error('Waited 5000 ms')
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
}

beforeEach(async () => {
  seen.watchers.length = 0
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-bursts-'))
  write('Hub.md', '# Hub\n')
  write('Folder/A.md', '# A\n\nSee [[B]].\n')
  write('Folder/B.md', '# B\n')
  write('Linker.md', 'See [[Folder/A]] and [[Hub]].\n')
  for (const relPath of others) write(relPath, `# ${path.basename(relPath, '.md')}\n`)
  vault = new Vault()
  await vault.open(root)
  seen.indexBuilt = 0
  seen.read.length = 0
})

afterEach(async () => {
  await vault.close()
  fs.rmSync(root, { recursive: true, force: true })
})

describe('many notes changed at once (decision 616)', () => {
  it('builds the link index once, when it is next read, with every change in it', async () => {
    for (const relPath of others) {
      write(relPath, `# ${path.basename(relPath, '.md')}\n\nLinks to [[Hub]].\n`)
      reported('change', relPath)
    }
    await until(() => others.every((relPath) => vault.getMeta(relPath)?.links.includes('Hub')))
    expect(vault.backlinks('Hub.md').map((note) => note.relPath).sort()).toEqual([...others, 'Linker.md'].sort())
    expect(seen.indexBuilt).toBe(1)
  })

  it('builds it once for many removed, and none of them is left in it', async () => {
    for (const relPath of others.slice(0, 20)) {
      fs.rmSync(path.join(root, relPath))
      reported('unlink', relPath)
    }
    await until(() => others.slice(0, 20).every((relPath) => vault.getMeta(relPath) === null))
    expect(vault.resolveLink('N3')).toBeNull()
    expect(vault.resolveLink('N33')).toBe('Other/N33.md')
    expect(seen.indexBuilt).toBe(1)
  })
})

describe('a move in a large vault (decision 616)', () => {
  it('reads the notes it moved and those whose links it rewrote, not the rest of the vault', async () => {
    expect(await vault.movePath('Folder', 'Moved')).toEqual({ relPath: 'Moved' })
    expect(readNames().filter((relPath) => relPath.startsWith('Other/'))).toEqual([])
    expect(vault.getMeta('Folder/A.md')).toBeNull()
    expect(vault.getMeta('Moved/A.md')?.links).toEqual(['B'])
    expect(fs.readFileSync(path.join(root, 'Linker.md'), 'utf8')).toBe('See [[Moved/A]] and [[Hub]].\n')
    expect(vault.backlinks('Moved/A.md').map((note) => note.relPath)).toEqual(['Linker.md'])
    expect(vault.backlinks('Moved/B.md').map((note) => note.relPath)).toEqual(['Moved/A.md'])
    expect((await vault.search('A')).some((hit) => hit.relPath === 'Moved/A.md')).toBe(true)
  })

  it('renames a note linked from many others building the link index once', async () => {
    for (const relPath of others) write(relPath, 'Links to [[Hub]].\n')
    await vault.reindex()
    seen.indexBuilt = 0
    expect(await vault.renameNote('Hub.md', 'Centre')).toEqual({ relPath: 'Centre.md' })
    expect(vault.backlinks('Centre.md')).toHaveLength(others.length + 1)
    expect(seen.indexBuilt).toBe(1)
  })
})
