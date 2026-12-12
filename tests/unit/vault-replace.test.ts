import fc from 'fast-check'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Vault } from '../../src/main/vault/store'

let root: string
let vault: Vault

async function openWith(files: Record<string, string>): Promise<void> {
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true })
    fs.writeFileSync(path.join(root, rel), text)
  }
  await vault.open(root)
}
const read = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8')
const LONG = Array.from({ length: 40 }, () => 'maybe maybe maybe maybe').join('\n')

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-replace-'))
  vault = new Vault()
})

afterEach(async () => {
  await vault.close()
  fs.rmSync(root, { recursive: true, force: true })
})

describe('a regular expression with ^ or $ (decision 272)', () => {
  const TASKS = '# Tasks\n\n- [ ] Ship it\nNot a task: - [ ] here\n- [ ] Write the date\n'

  it('finds them at the start or end of each line, as the rows show and the find bar reads them', async () => {
    await openWith({ 'Tasks.md': TASKS, 'Windows.md': TASKS.replace(/\n/g, '\r\n') })
    for (const [query, lines] of [['^- \\[ \\]', [2, 4]], ['date$', [4]]] as const) {
      const hits = await vault.search(query, { regex: true })
      expect(hits.map((hit) => hit.relPath).sort()).toEqual(['Tasks.md', 'Windows.md'])
      for (const hit of hits) {
        expect(hit.matches.map((match) => match.line)).toEqual(lines)
        expect(hit.count).toBe(lines.length)
      }
    }
  })

  it('replaces each line it matches, and only those, keeping a note’s line endings', async () => {
    await openWith({ 'Tasks.md': TASKS, 'Windows.md': TASKS.replace(/\n/g, '\r\n') })
    const done = await vault.replaceAll('^- \\[ \\]', '- [x]', { regex: true })
    expect(done.replacements).toBe(4)
    const after = '# Tasks\n\n- [x] Ship it\nNot a task: - [ ] here\n- [x] Write the date\n'
    expect(read('Tasks.md')).toBe(after)
    expect(read('Windows.md')).toBe(after.replace(/\n/g, '\r\n'))
  })

  it('quotes each line of a note with Windows line endings once, as it would the same note with plain ones', async () => {
    await openWith({ 'Plain.md': 'one\ntwo\n', 'Windows.md': 'one\r\ntwo\r\n' })
    const plan = await vault.replacePlan('^', '> ', { regex: true })
    await vault.replaceAll('^', '> ', { regex: true })
    expect(read('Plain.md')).toBe('> one\n> two\n> ')
    expect(read('Windows.md')).toBe('> one\r\n> two\r\n> ')
    expect(plan).toEqual({ notes: 2, replacements: 6 })
  })
})

describe('search counts', () => {
  it('gives each note its full count, and lists every match in it', async () => {
    await openWith({ 'Long.md': LONG })
    for (const options of [{}, { regex: true }]) {
      const [hit] = await vault.search('maybe', options)
      expect(hit.count).toBe(160)
      expect(hit.matches).toHaveLength(160)
    }
  })
})

describe('replacing across the vault', () => {
  it('plans exactly what it then does', async () => {
    await openWith({ 'Long.md': LONG, 'Other.md': 'maybe not', 'None.md': 'nothing' })
    const plan = await vault.replacePlan('maybe', 'perhaps')
    expect(plan).toEqual({ notes: 2, replacements: 161 })
    const done = await vault.replaceAll('maybe', 'perhaps')
    expect({ notes: done.notes, replacements: done.replacements }).toEqual(plan)
    expect(read('Other.md')).toBe('perhaps not')
    expect(read('None.md')).toBe('nothing')
  })

  it('keeps to the notes a file: filter names, as the search does', async () => {
    await openWith({ 'Keep.md': 'maybe', 'Change.md': 'maybe' })
    expect(await vault.replacePlan('file:change maybe', 'perhaps')).toEqual({ notes: 1, replacements: 1 })
    await vault.replaceAll('file:change maybe', 'perhaps')
    expect(read('Keep.md')).toBe('maybe')
    expect(read('Change.md')).toBe('perhaps')
  })

  it('inserts a plain replacement as typed', async () => {
    await openWith({ 'Price.md': 'cost: X' })
    await vault.replaceAll('X', '$& $1')
    expect(read('Price.md')).toBe('cost: $& $1')
  })

  it('undoes a replace, note by note, unless a note was edited since', async () => {
    await openWith({ 'A.md': 'maybe a', 'B.md': 'maybe b' })
    const { changes } = await vault.replaceAll('maybe', 'perhaps')
    fs.writeFileSync(path.join(root, 'B.md'), 'perhaps b, edited since')
    expect(await vault.undoReplace(changes)).toEqual({ restored: 1, skipped: ['B.md'] })
    expect(read('A.md')).toBe('maybe a')
    expect(read('B.md')).toBe('perhaps b, edited since')
  })

  it('skips a note that is gone by the time of the undo', async () => {
    await openWith({ 'A.md': 'maybe' })
    const { changes } = await vault.replaceAll('maybe', 'perhaps')
    fs.rmSync(path.join(root, 'A.md'))
    expect(await vault.undoReplace(changes)).toEqual({ restored: 0, skipped: ['A.md'] })
  })
})

describe('replacing, for any notes and query', () => {
  it('counts what it plans, plans what it does, and an undo gives every note back', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.array(fc.constantFrom('maybe', 'cat', ' ', '\n', 'x'), { maxLength: 20 }).map((p) => p.join('')), { minLength: 1, maxLength: 4 }),
        fc.constantFrom('maybe', 'cat', 'x'),
        async (texts, query) => {
          await vault.close()
          fs.rmSync(root, { recursive: true, force: true })
          fs.mkdirSync(root)
          vault = new Vault()
          await openWith(Object.fromEntries(texts.map((t, i) => [`n${i}.md`, `${t} end`])))
          const before = texts.map((_, i) => read(`n${i}.md`))
          const plan = await vault.replacePlan(query, 'Q')
          const done = await vault.replaceAll(query, 'Q')
          expect({ notes: done.notes, replacements: done.replacements }).toEqual(plan)
          expect(await vault.undoReplace(done.changes)).toEqual({ restored: done.notes, skipped: [] })
          expect(texts.map((_, i) => read(`n${i}.md`))).toEqual(before)
        }
      ),
      { numRuns: 20 }
    )
  })
})

describe('undoing a replace, when it can’t', () => {
  it('writes nothing outside the vault, whatever path it is handed', async () => {
    await openWith({ 'A.md': 'x' })
    await expect(vault.undoReplace([{ relPath: '../outside.md', before: 'b', after: 'a' }])).rejects.toThrow()
    expect(fs.existsSync(path.join(root, '../outside.md'))).toBe(false)
  })

  it('skips everything when no vault is open', async () => {
    await vault.close()
    expect(await new Vault().undoReplace([{ relPath: 'A.md', before: 'b', after: 'a' }])).toEqual({ restored: 0, skipped: ['A.md'] })
  })
})
