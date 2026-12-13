/**
 * A note not saved as UTF-8 is read-only until converted (PROGRESS.md decision 481). Older Windows tools saved text
 * as Windows-1252, in which "Café" ends in a byte that is no UTF-8. Stone read it as "Caf�", and its next write of
 * the note, a link rewrite in a note no one had opened included, put the � in for good. A temporary vault.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Vault } from '../../src/main/vault/store'

let root: string
let vault: Vault
/** "Café", linking to Plan, as Windows-1252. */
const OLD = Buffer.from([...Buffer.from('# Old\n\nCaf'), 0xe9, ...Buffer.from(' with [[Plan]]\n')])

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-not-utf8-'))
  fs.writeFileSync(path.join(root, 'Old.md'), OLD)
  fs.writeFileSync(path.join(root, 'Plan.md'), '# Plan\n')
  fs.writeFileSync(path.join(root, 'New.md'), '# New\n\nSee [[Plan]]\n')
  vault = new Vault()
  await vault.open(root)
})

afterEach(async () => {
  await vault.close()
  fs.rmSync(root, { recursive: true, force: true })
})

const bytesOf = (relPath: string): Buffer => fs.readFileSync(path.join(root, relPath))

describe('a note not saved as UTF-8 (decision 481)', () => {
  it('is marked when read, and a UTF-8 note is not', async () => {
    expect((await vault.getNote('Old.md'))?.notUtf8).toBe(true)
    expect((await vault.getNote('New.md'))?.notUtf8).toBeUndefined()
  })

  it('is not saved over, and says why', async () => {
    const saved = await vault.saveNote('Old.md', '# Old\n\nCaf� typed\n')
    expect(saved).toEqual({ ok: false, error: expect.stringContaining('not saved as UTF-8') })
    expect(bytesOf('Old.md').equals(OLD)).toBe(true)
  })

  it('is left out of the link rewrites of a rename, while the other notes follow it', async () => {
    await vault.renameNote('Plan.md', 'Roadmap')
    expect(bytesOf('Old.md').equals(OLD)).toBe(true)
    expect(bytesOf('New.md').toString('utf8')).toBe('# New\n\nSee [[Roadmap]]\n')
  })

  it('takes no task appended to it', async () => {
    fs.mkdirSync(path.join(root, 'Inbox'))
    fs.writeFileSync(path.join(root, 'Inbox', 'Tasks.md'), OLD)
    await vault.reindex()
    await expect(vault.appendTask('Inbox', '- [ ] Call')).rejects.toThrow('not saved as UTF-8')
    expect(bytesOf('Inbox/Tasks.md').equals(OLD)).toBe(true)
  })

  it('is converted to UTF-8 on request, its letters kept, and then saves', async () => {
    await vault.convertToUtf8('Old.md')
    expect(bytesOf('Old.md').toString('utf8')).toBe('# Old\n\nCafé with [[Plan]]\n')
    expect((await vault.getNote('Old.md'))?.notUtf8).toBeUndefined()
    expect(await vault.saveNote('Old.md', '# Old\n\nCafé, edited\n')).toMatchObject({ ok: true })
  })

  it('leaves a UTF-8 note as it is when asked to convert it', async () => {
    const before = bytesOf('New.md')
    await vault.convertToUtf8('New.md')
    expect(bytesOf('New.md').equals(before)).toBe(true)
  })
})
