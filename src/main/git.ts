import { execFile } from 'node:child_process'
import { stat } from 'node:fs/promises'
import path from 'node:path'
import { parseBranch, type BranchState } from '@shared/git'
import { spawnEnv } from './lib/login-shell'
import { withLf } from '@shared/line-endings'

/**
 * Reading the Git repository a vault is in (PROGRESS.md decision 98): the
 * branch, and a note as it was last committed. Nothing here writes to the
 * repository, and nothing runs `git` until the user has allowed it for that
 * repository, which `ipc.ts` checks: a repository's own settings can name
 * programs Git runs (fsmonitor, filters), and a vault cloned from someone else
 * should not run them by being opened.
 */

/** Long enough for a large repository's status; a hung git is stopped rather than waited on. */
const GIT_TIMEOUT_MS = 15_000

/** The repository folder holding `dir`, found by looking for `.git` upward, without running git. */
export async function findRepository(dir: string): Promise<string | null> {
  let at = path.resolve(dir)
  for (;;) {
    const found = await stat(path.join(at, '.git')).catch(() => null)
    if (found) return at
    const parent = path.dirname(at)
    if (parent === at) return null
    at = parent
  }
}

async function runGit(cwd: string, args: string[]): Promise<string | null> {
  const env = {
    ...(await spawnEnv()),
    // Reading must not take the index lock or rewrite the index, which status
    // otherwise does to refresh it, racing a commit made in a terminal.
    GIT_OPTIONAL_LOCKS: '0',
    GIT_TERMINAL_PROMPT: '0'
  }
  return new Promise((resolve) => {
    execFile('git', args, { cwd, env, encoding: 'utf8', timeout: GIT_TIMEOUT_MS, maxBuffer: 32 * 1024 * 1024 }, (error, stdout) =>
      resolve(error ? null : stdout)
    )
  })
}

export async function branchState(vaultPath: string): Promise<BranchState | null> {
  if (!(await findRepository(vaultPath))) return null
  const output = await runGit(vaultPath, ['status', '--porcelain=v2', '--branch', '-z', '--untracked-files=no'])
  return output === null ? null : parseBranch(output)
}

/** A note as it was in the last commit; null when it was not in it. */
export async function headText(vaultPath: string, relPath: string): Promise<string | null> {
  if (!(await findRepository(vaultPath))) return null
  // `./` makes the path relative to the vault, which may be a folder of the repository.
  const text = await runGit(vaultPath, ['show', `HEAD:./${relPath}`])
  // Compared line by line with the editor's text, which has plain line breaks (decision 147).
  return text === null ? null : withLf(text)
}
