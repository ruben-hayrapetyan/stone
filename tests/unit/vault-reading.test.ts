import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as files from '../../src/main/vault/fs'
import * as words from '../../src/shared/word-count'
import { Vault } from '../../src/main/vault/store'

/**
 * Reading a vault read one note at a time and counted each note's words twice: of the 2.7 s 5,000 notes took, 1.1 s
 * was waiting on one file after another and 0.23 s the second count (PROGRESS.md decision 661, the fourth audit's
 * long-sessions 9).
 */

let reading = 0
let mostAtOnce = 0

vi.mock('../../src/main/vault/fs', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../src/main/vault/fs')>()
  const readNote = async (absPath: string): Promise<string> => {
    reading++
    mostAtOnce = Math.max(mostAtOnce, reading)
    try {
      await new Promise((resolve) => setTimeout(resolve, 1))
      return await real.readNote(absPath)
    } finally {
      reading--
    }
  }
  return { ...real, readNote: vi.fn(readNote) }
})

vi.mock('../../src/shared/word-count', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../src/shared/word-count')>()
  return { ...real, countWords: vi.fn(real.countWords) }
})

let root: string
let vault: Vault

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-reading-'))
  for (let i = 0; i < 40; i++) fs.writeFileSync(path.join(root, `Note ${i}.md`), `# Note ${i}\n\nWords number ${i}.\n`)
  vault = new Vault()
  mostAtOnce = 0
  vi.mocked(words.countWords).mockClear()
})

afterEach(async () => {
  await vault.close()
  fs.rmSync(root, { recursive: true, force: true })
})

describe('reading a vault (decision 661)', () => {
  it('reads several notes at once', async () => {
    await vault.open(root)
    expect(vi.mocked(files.readNote)).toHaveBeenCalled()
    expect(mostAtOnce).toBeGreaterThan(1)
    expect(vault.listNotes()).toHaveLength(40)
  })

  it('counts each note’s words once', async () => {
    await vault.open(root)
    expect(vi.mocked(words.countWords)).toHaveBeenCalledTimes(40)
    let counted = 0
    for (let i = 0; i < 40; i++) counted += words.countWords(`# Note ${i}\n\nWords number ${i}.\n`)
    expect(vault.stats().words).toBe(counted)
  })
})
