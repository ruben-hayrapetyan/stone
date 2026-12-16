/**
 * The vault's index is kept between launches (PROGRESS.md decision 696, the fourth audit's long-sessions 9). Each
 * launch and each vault opened parsed every note and built the search index again, about 1.5 s of the 1.6 s it took
 * to open 5,000 notes. Now each note's parse and the search index are kept in a file in the settings folder, and an
 * open reads every file, as before, but parses and indexes only the notes whose text is not the one kept. What it
 * finds must be what an open without the file finds.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import fc from 'fast-check'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parseNote } from '../../src/main/vault/parse'
import { Vault } from '../../src/main/vault/store'

vi.mock('../../src/main/vault/parse', async (original) => {
  const real = await original<typeof import('../../src/main/vault/parse')>()
  return { ...real, parseNote: vi.fn(real.parseNote) }
})

let root = ''
let vaultPath = ''
let kept = ''

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-kept-index-'))
  vaultPath = path.join(root, 'vault')
  kept = path.join(root, 'index-cache')
  fs.mkdirSync(vaultPath)
})

afterEach(() => {
  vi.useRealTimers()
  fs.rmSync(root, { recursive: true, force: true })
})

const write = (notes: Record<string, string | null>): void => {
  for (const [relPath, text] of Object.entries(notes)) {
    const file = path.join(vaultPath, relPath)
    if (text === null) fs.rmSync(file)
    else fs.writeFileSync(file, text)
  }
}

/** A launch: the vault opened with its index kept by `build`, and closed again once `look` has read it. */
async function launch<T>(build: string, look: (vault: Vault) => Promise<T> | T): Promise<T> {
  const vault = new Vault()
  vault.keepIndexIn(kept, build)
  await vault.open(vaultPath)
  try {
    return await look(vault)
  } finally {
    await vault.close()
  }
}

/** Everything an open finds that the rest of Stone reads, to compare a kept index with one built afresh. */
async function found(vault: Vault, words: string[]) {
  const hitsOf = async (word: string): Promise<string[]> => (await vault.search(word)).map((hit) => hit.relPath).sort()
  const hits = await Promise.all(words.map(hitsOf))
  return {
    notes: vault.listNotes().sort((a, b) => a.relPath.localeCompare(b.relPath)),
    tasks: vault.allTasks().sort((a, b) => a.id.localeCompare(b.id)),
    backlinks: vault.listNotes().map((note) => [note.relPath, vault.backlinks(note.relPath).map((n) => n.relPath)]),
    hits
  }
}

const fresh = async (words: string[]) => {
  const vault = new Vault()
  await vault.open(vaultPath)
  try {
    return await found(vault, words)
  } finally {
    await vault.close()
  }
}

const parsedNow = (): string[] => vi.mocked(parseNote).mock.calls.map(([relPath]) => relPath).sort()

describe('a vault opened again with its index kept (decision 696)', () => {
  it('parses only the notes changed or added since, and finds what a fresh open finds', async () => {
    write({ 'Same.md': '# Same\n\nquartz [[Changed]]\n', 'Changed.md': '# Changed\n\ncedar\n', 'Gone.md': 'ember\n' })
    await launch('b1', () => undefined)
    write({ 'Changed.md': '# Changed\n\nwillow\n- [ ] prune #garden\n', 'Gone.md': null })
    write({ 'New.md': 'falcon [[Same]]\n' })
    vi.mocked(parseNote).mockClear()
    const words = ['quartz', 'cedar', 'willow', 'ember', 'falcon', 'garden']
    const withKept = await launch('b1', (vault) => found(vault, words))
    expect(parsedNow()).toEqual(['Changed.md', 'New.md'])
    expect(withKept).toEqual(await fresh(words))
    expect(withKept.hits).toEqual([['Same.md'], [], ['Changed.md'], [], ['New.md'], ['Changed.md']])
  })

  it('parses nothing when nothing has changed', async () => {
    write({ 'A.md': '# A\n', 'B.md': '# B\n' })
    await launch('b1', () => undefined)
    vi.mocked(parseNote).mockClear()
    await launch('b1', () => undefined)
    expect(parsedNow()).toEqual([])
  })

  it('parses every note again for another build of Stone', async () => {
    write({ 'A.md': '# A\n', 'B.md': '# B\n' })
    await launch('b1', () => undefined)
    vi.mocked(parseNote).mockClear()
    await launch('b2', () => undefined)
    expect(parsedNow()).toEqual(['A.md', 'B.md'])
  })

  it('reads a task due @today again on another day, so it is due that day', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 14, 12))
    write({ 'Calls.md': '- [ ] call the venue @today\n', 'Other.md': '- [ ] post the letters 📅 2026-12-20\n' })
    await launch('b1', () => undefined)
    vi.setSystemTime(new Date(2026, 11, 15, 12))
    vi.mocked(parseNote).mockClear()
    const due = await launch('b1', (vault) => vault.allTasks().map((task) => [task.relPath, task.due]).sort())
    expect(parsedNow()).toEqual(['Calls.md'])
    expect(due).toEqual([['Calls.md', '2026-12-15'], ['Other.md', '2026-12-20']])
  })

  it('reads every note when the kept file cannot be read, and keeps a good one again', async () => {
    write({ 'A.md': '# A\n\nquartz\n' })
    await launch('b1', () => undefined)
    for (const name of fs.readdirSync(kept)) fs.writeFileSync(path.join(kept, name), '{"build": "b1", "notes": {"A.md"')
    vi.mocked(parseNote).mockClear()
    const withBroken = await launch('b1', (vault) => found(vault, ['quartz']))
    expect(parsedNow()).toEqual(['A.md'])
    expect(withBroken).toEqual(await fresh(['quartz']))
    vi.mocked(parseNote).mockClear()
    await launch('b1', () => undefined)
    expect(parsedNow()).toEqual([])
  })
})

describe('a vault opened again with its index kept, for any changes between launches (decision 696)', () => {
  const names = ['A.md', 'B.md', 'C.md', 'D.md']
  const words = ['quartz', 'cedar', 'willow', 'ember']
  const text = fc
    .tuple(fc.constantFrom(...words), fc.constantFrom('', '[[A]] ', '- [ ] task #tag\n'), fc.boolean())
    .map(([word, more, titled]) => `${titled ? `# ${word}\n\n` : ''}${more}${word}\n`)
  const options = Object.fromEntries(names.map((name) => [name, fc.option(text)]))
  const notes = fc.record(options as Record<string, fc.Arbitrary<string | null>>)

  it('finds what an open without the kept index finds', async () => {
    await fc.assert(
      fc.asyncProperty(notes, notes, async (before, after) => {
        fs.rmSync(kept, { recursive: true, force: true })
        for (const name of names) fs.rmSync(path.join(vaultPath, name), { force: true })
        write(Object.fromEntries(Object.entries(before).filter(([, t]) => t !== null)))
        await launch('b1', () => undefined)
        // A note neither launch has is left unwritten: deleting a file that is not there is no change.
        const changes = names.filter((name) => after[name] !== null || before[name] !== null)
        write(Object.fromEntries(changes.map((name) => [name, after[name]])))
        expect(await launch('b1', (vault) => found(vault, words))).toEqual(await fresh(words))
      }),
      { numRuns: 25 }
    )
  }, 120_000)
})
