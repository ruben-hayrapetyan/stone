import path from 'node:path'

/** Directories never worth walking, and sync-engine bookkeeping we must not touch. */
const IGNORED_DIRS = new Set([
  '.git',
  '.stone',
  '.obsidian',
  '.trash',
  '.smart-env',
  'node_modules',
  '.DS_Store',
  '__pycache__',
  '.Trash'
])

/** iCloud leaves `.foo.md.icloud` stubs for evicted files; they hold no content. */
const PLACEHOLDER_RE = /\.icloud$|^~\$|\.tmp$|\.crswap$/

export function isIgnored(name: string): boolean {
  return IGNORED_DIRS.has(name) || PLACEHOLDER_RE.test(name)
}

/**
 * Whether the watcher passes over a path. Only the folders inside the vault
 * count: testing the whole path left a vault kept under `node_modules` or a
 * folder ending in `.tmp` unwatched (decision 128).
 */
export function skippedInVault(vaultPath: string, absPath: string): boolean {
  return path.relative(vaultPath, absPath).split(/[\\/]/).some(isIgnored)
}
