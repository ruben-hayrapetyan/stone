/**
 * Stone's own copies inside a vault, kept out of version control (PROGRESS.md decision 159): the snapshots, the
 * backups and the trash hold earlier text and deleted notes, which `git add -A` would otherwise commit. VS Code
 * keeps its local history outside the folder. What travels with the vault, `.stone/settings.json`, comments and
 * plugins, is left to the repository. A temporary vault and a real git, with no user configuration.
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { writeBackup, writeSnapshot } from '../../src/main/vault/fs'
import { trashNote } from '../../src/main/vault/trash'

const GIT_ENV = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' }
const git = (...args: string[]): string => execFileSync('git', args, { cwd: vault, env: GIT_ENV, encoding: 'utf8' })

let vault: string

beforeEach(() => {
  vault = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-kept-out-'))
  git('init', '-q')
})

afterEach(() => {
  fs.chmodSync(vault, 0o755)
  fs.rmSync(vault, { recursive: true, force: true })
})

/** What `git add -A` would take, by path. */
function untracked(): string[] {
  return git('status', '--porcelain', '--untracked-files=all').split('\n').filter(Boolean).map((line) => line.slice(3)).sort()
}

describe('Stone’s own copies in a vault that is a git repository', () => {
  it('leaves the snapshots, the backups and the trash out of what git would add', async () => {
    fs.writeFileSync(path.join(vault, 'Plan.md'), 'plan')
    fs.writeFileSync(path.join(vault, 'Old.md'), 'old')
    await writeSnapshot(vault, 'Plan.md', 'plan, before')
    await writeBackup(vault, 'Plan.md', 'plan, kept')
    await trashNote(vault, path.join(vault, 'Old.md'))
    expect(untracked()).toEqual(['Plan.md'])
  })

  it('leaves the vault’s settings and comments to the repository', async () => {
    fs.mkdirSync(path.join(vault, '.stone'))
    fs.writeFileSync(path.join(vault, '.stone', 'settings.json'), '{}')
    fs.writeFileSync(path.join(vault, '.stone', 'comments.json'), '[]')
    await writeSnapshot(vault, 'Plan.md', 'plan')
    expect(untracked()).toEqual(['.stone/comments.json', '.stone/settings.json'])
  })

  it('does not write over a .gitignore the folder already has', async () => {
    fs.mkdirSync(path.join(vault, '.trash'))
    fs.writeFileSync(path.join(vault, '.trash', '.gitignore'), '# mine\n')
    fs.writeFileSync(path.join(vault, 'Old.md'), 'old')
    await trashNote(vault, path.join(vault, 'Old.md'))
    expect(fs.readFileSync(path.join(vault, '.trash', '.gitignore'), 'utf8')).toBe('# mine\n')
  })
})
