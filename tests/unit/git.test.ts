/**
 * Reading a vault's Git repository (PROGRESS.md decision 98), with the real
 * `git` against temporary repositories; a bare repository stands in for the
 * remote, so nothing touches the network.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { branchState, findRepository, headText } from '../../src/main/git'

const GIT_ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.invalid',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.invalid',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1'
}

const git = (cwd: string, ...args: string[]): string => execFileSync('git', args, { cwd, env: GIT_ENV, encoding: 'utf8' })

function tempDir(): string {
  return mkdtempSync(path.join(os.tmpdir(), 'stone-git-'))
}

/** A repository with the given files committed. */
function repo(files: Record<string, string> = {}): string {
  const dir = tempDir()
  git(dir, 'init', '-q', '-b', 'main')
  for (const [relPath, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, relPath)), { recursive: true })
    writeFileSync(path.join(dir, relPath), text)
  }
  if (Object.keys(files).length > 0) {
    git(dir, 'add', '-A')
    git(dir, 'commit', '-q', '-m', 'first')
  }
  return dir
}

describe('findRepository', () => {
  it('finds the repository a vault is in, at its top or in a folder of it, without running git', async () => {
    const top = repo({ 'notes/a.md': 'a' })
    expect(await findRepository(top)).toBe(top)
    expect(await findRepository(path.join(top, 'notes'))).toBe(top)
  })

  it('finds a worktree, whose .git is a file', async () => {
    const main = repo({ 'a.md': 'a' })
    const other = path.join(tempDir(), 'wt')
    git(main, 'worktree', 'add', '-q', other)
    expect(await findRepository(other)).toBe(other)
  })

  it('finds nothing outside a repository', async () => {
    expect(await findRepository(tempDir())).toBeNull()
  })
})

describe('branchState', () => {
  it('names the branch and its commit, with nothing to push in a repository with no remote', async () => {
    const dir = repo({ 'a.md': 'a' })
    const state = await branchState(dir)
    expect(state).toMatchObject({ head: 'main', upstream: null, ahead: 0, behind: 0 })
    expect(state?.commit).toBe(git(dir, 'rev-parse', 'HEAD').trim())
  })

  it('knows a repository with no commits yet', async () => {
    expect(await branchState(repo())).toMatchObject({ head: 'main', commit: null })
  })

  it('counts commits not pushed, and commits fetched but not pulled', async () => {
    const remote = tempDir()
    git(remote, 'init', '-q', '--bare', '-b', 'main')
    const mine = repo({ 'a.md': 'a' })
    git(mine, 'remote', 'add', 'origin', remote)
    git(mine, 'push', '-q', '-u', 'origin', 'main')
    const theirs = path.join(tempDir(), 'theirs')
    git(os.tmpdir(), 'clone', '-q', remote, theirs)
    writeFileSync(path.join(theirs, 'b.md'), 'b')
    git(theirs, 'add', '-A')
    git(theirs, 'commit', '-q', '-m', 'theirs')
    git(theirs, 'push', '-q')
    writeFileSync(path.join(mine, 'c.md'), 'c')
    git(mine, 'add', '-A')
    git(mine, 'commit', '-q', '-m', 'mine')
    git(mine, 'fetch', '-q')
    expect(await branchState(mine)).toMatchObject({ head: 'main', upstream: 'origin/main', ahead: 1, behind: 1 })
  })

  it('leaves the repository as it was: reading never rewrites the index', async () => {
    const dir = repo({ 'a.md': 'a' })
    const index = path.join(dir, '.git', 'index')
    const before = statSync(index).mtimeMs
    const later = new Date(Date.now() + 60_000)
    utimesSync(path.join(dir, 'a.md'), later, later)
    await branchState(dir)
    expect(statSync(index).mtimeMs).toBe(before)
  })

  it('is null outside a repository', async () => {
    expect(await branchState(tempDir())).toBeNull()
  })
})

describe('headText', () => {
  it('gives a note as it was last committed, whatever is on disk now', async () => {
    const dir = repo({ 'Plan.md': 'one\ntwo\n' })
    writeFileSync(path.join(dir, 'Plan.md'), 'one\nTWO\nthree\n')
    expect(await headText(dir, 'Plan.md')).toBe('one\ntwo\n')
  })

  it('gives a note committed with CRLF line endings with plain line breaks, as the editor holds it', async () => {
    const dir = repo({ 'Crlf.md': 'one\r\ntwo\r\n' })
    expect(await headText(dir, 'Crlf.md')).toBe('one\ntwo\n')
  })

  it('reads a note by its place in the vault when the vault is a folder of the repository', async () => {
    const top = repo({ 'vault/Ideas/My plan — draft.md': 'café\n' })
    expect(await headText(path.join(top, 'vault'), 'Ideas/My plan — draft.md')).toBe('café\n')
  })

  it('is null for a note never committed, a repository with no commits, and a folder with no repository', async () => {
    const dir = repo({ 'a.md': 'a' })
    writeFileSync(path.join(dir, 'new.md'), 'new')
    expect(await headText(dir, 'new.md')).toBeNull()
    const empty = repo()
    writeFileSync(path.join(empty, 'a.md'), 'a')
    expect(await headText(empty, 'a.md')).toBeNull()
    expect(await headText(tempDir(), 'a.md')).toBeNull()
  })
})
