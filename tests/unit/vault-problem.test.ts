import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { describeVaultProblem } from '../../src/shared/vault-problem'
import { openProblemOf, rememberOpenProblem, vaultProblem } from '../../src/main/vault/check'

describe('describeVaultProblem', () => {
  it('says a missing vault is gone, and how that happens', () => {
    expect(describeVaultProblem('/v', 'ENOENT')).toBe(
      'The vault folder /v is gone. It may have been moved, renamed or deleted, or be on a drive that isn’t connected.'
    )
  })

  it('says a file is not a folder', () => {
    expect(describeVaultProblem('/v', 'ENOTDIR')).toBe('/v is a file, not a folder.')
  })

  it('says Stone may not read it, and where to change that', () => {
    const text = 'Stone isn’t allowed to read /v. Check the folder’s permissions, or give Stone access in System Settings › Privacy & Security › Files and Folders.'
    expect(describeVaultProblem('/v', 'EACCES')).toBe(text)
    expect(describeVaultProblem('/v', 'EPERM')).toBe(text)
  })

  it('passes on anything else as it came', () => {
    expect(describeVaultProblem('/v', 'EIO', 'i/o error')).toBe('The vault at /v couldn’t be opened: i/o error.')
    expect(describeVaultProblem('/v', undefined)).toBe('The vault at /v couldn’t be opened: unknown error.')
  })
})

describe('vaultProblem', () => {
  let dir = ''
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-vault-check-'))
  })
  afterEach(() => {
    fs.chmodSync(dir, 0o755)
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('finds nothing wrong with a folder it can read', async () => {
    expect(await vaultProblem(dir)).toBeNull()
  })

  it('finds a missing folder, and does not make it', async () => {
    const gone = path.join(dir, 'gone')
    expect(await vaultProblem(gone)).toMatch(/is gone/)
    expect(fs.existsSync(gone)).toBe(false)
  })

  it('finds a file where the folder should be', async () => {
    const file = path.join(dir, 'file')
    fs.writeFileSync(file, '')
    expect(await vaultProblem(file)).toMatch(/is a file, not a folder/)
  })

  // Root reads every folder whatever its permissions, so this case means nothing there.
  it.skipIf(process.getuid?.() === 0)('finds a folder it may not read', async () => {
    fs.chmodSync(dir, 0o000)
    expect(await vaultProblem(dir)).toMatch(/isn’t allowed to read/)
  })
})

describe('a window’s open problem', () => {
  it('is kept for that window until it opens a vault', () => {
    const one = {}
    const other = {}
    rememberOpenProblem(one, { vaultPath: '/v', message: 'gone' })
    expect(openProblemOf(one)).toEqual({ vaultPath: '/v', message: 'gone' })
    expect(openProblemOf(other)).toBeNull()
    rememberOpenProblem(one, null)
    expect(openProblemOf(one)).toBeNull()
  })
})
