/**
 * The names Stone stamps with the time it made a file (PROGRESS.md decision 197): a pasted or inserted file, and
 * the copy kept when a note changed on disk while it was being edited. Both show in the vault, so their stamp is
 * on the local clock; it was in UTC, which named a picture pasted at 21:42 on 11 December in New York
 * `2026-12-12T02-42-58`. A temporary vault, and only the date faked.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { saveAttachment, writeNoteAtomic } from '../../src/main/vault/fs'

const zone = process.env.TZ
beforeAll(() => {
  process.env.TZ = 'America/New_York'
})
afterAll(() => {
  if (zone === undefined) delete process.env.TZ
  else process.env.TZ = zone
})

let vault: string

beforeEach(() => {
  vault = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-stamped-'))
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(Date.UTC(2026, 11, 12, 2, 42, 58)))
})

afterEach(() => {
  vi.useRealTimers()
  fs.rmSync(vault, { recursive: true, force: true })
})

describe('a file stamped with the time it was made (decision 197)', () => {
  it('names an inserted picture by the local clock', async () => {
    const saved = await saveAttachment(vault, 'Attachments', new Uint8Array([1, 2, 3]), 'my pic.png')
    expect(saved).toBe('Attachments/my pic 2026-12-11T21-42-58.png')
  })

  it('names the copy kept from a change on disk by the local clock', async () => {
    const note = path.join(vault, 'Plan.md')
    fs.writeFileSync(note, 'changed elsewhere')
    const result = await writeNoteAtomic(note, 'mine', 'a hash from before the change')
    expect(path.basename(result.conflictBackup ?? '')).toBe('Plan (conflict 2026-12-11T21-42-58).md')
  })

  it('names the copy of a note written README.MD by its name alone (decision 293)', async () => {
    const note = path.join(vault, 'README.MD')
    fs.writeFileSync(note, 'changed elsewhere')
    const result = await writeNoteAtomic(note, 'mine', 'a hash from before the change')
    expect(path.basename(result.conflictBackup ?? '')).toBe('README (conflict 2026-12-11T21-42-58).md')
  })
})
