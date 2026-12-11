import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Vault } from '../../src/main/vault/store'

/**
 * A note written with CRLF line endings, as on Windows (PROGRESS.md decision 147). The editor holds plain line
 * breaks, and the note used to reach it with CRLF: a key saved the whole file in LF, and a change made outside
 * Stone grew a blank last line.
 */

let root: string
let vault: Vault

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-crlf-'))
  fs.writeFileSync(path.join(root, 'Crlf.md'), '# Windows\r\n\r\none\r\ntwo\r\n')
  fs.writeFileSync(path.join(root, 'Plain.md'), '# Plain\n\none\n')
  vault = new Vault()
  await vault.open(root)
})

afterEach(async () => {
  await vault.close()
  fs.rmSync(root, { recursive: true, force: true })
})

const onDisk = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8')
const conflictCopies = (): string[] => fs.readdirSync(root).filter((name) => name.includes('(conflict'))

describe('a note written with CRLF', () => {
  it('reaches the editor with plain line breaks', async () => {
    expect((await vault.getNote('Crlf.md'))?.content).toBe('# Windows\n\none\ntwo\n')
  })

  it('is saved with CRLF still, and with no conflict, however many times it is saved', async () => {
    await vault.getNote('Crlf.md')
    const first = await vault.saveNote('Crlf.md', '# Windows\n\none\nTWO\n', vault.getHash('Crlf.md') ?? undefined)
    expect(first.ok).toBe(true)
    expect(onDisk('Crlf.md')).toBe('# Windows\r\n\r\none\r\nTWO\r\n')
    const second = await vault.saveNote('Crlf.md', '# Windows\n\none\nTWO\nthree\n', first.ok ? first.hash : undefined)
    expect(second.ok).toBe(true)
    expect(onDisk('Crlf.md')).toBe('# Windows\r\n\r\none\r\nTWO\r\nthree\r\n')
    expect(conflictCopies()).toEqual([])
  })

  it('keeps no earlier version for a save that changes nothing but how the editor holds its lines', async () => {
    await vault.getNote('Crlf.md')
    await vault.saveNote('Crlf.md', '# Windows\n\none\ntwo\n', vault.getHash('Crlf.md') ?? undefined)
    expect(onDisk('Crlf.md')).toBe('# Windows\r\n\r\none\r\ntwo\r\n')
    expect(fs.existsSync(path.join(root, '.stone', 'backups'))).toBe(false)
  })
})

describe('a note written with LF', () => {
  it('is saved with LF, and so is a new note', async () => {
    await vault.getNote('Plain.md')
    await vault.saveNote('Plain.md', '# Plain\n\none\ntwo\n', vault.getHash('Plain.md') ?? undefined)
    expect(onDisk('Plain.md')).toBe('# Plain\n\none\ntwo\n')
    await vault.saveNote('New.md', '# New\n\nbody\n')
    expect(onDisk('New.md')).toBe('# New\n\nbody\n')
  })
})
