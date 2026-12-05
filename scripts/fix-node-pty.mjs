/**
 * Lets node-pty start shells (PROGRESS.md decision 104).
 *
 * node-pty starts each shell through a small `spawn-helper` program that
 * ships beside its binary, and the copies in its prebuilt folders can arrive
 * without permission to run, which fails every terminal with "posix_spawnp
 * failed". Its own post-install step is meant to fix this; this does the same
 * in case that step was skipped. electron-builder keeps the permission when
 * it packages the app.
 *
 * Runs from `postinstall`, and is safe to run repeatedly.
 */

import { chmodSync, existsSync, readdirSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'

if (process.platform !== 'win32') {
  const require = createRequire(import.meta.url)
  let root
  try {
    root = path.dirname(path.dirname(require.resolve('node-pty')))
  } catch {
    process.exit(0)
  }
  const folders = [path.join(root, 'build', 'Release')]
  const prebuilds = path.join(root, 'prebuilds')
  if (existsSync(prebuilds)) for (const name of readdirSync(prebuilds)) folders.push(path.join(prebuilds, name))
  for (const folder of folders) {
    const helper = path.join(folder, 'spawn-helper')
    if (existsSync(helper) && (statSync(helper).mode & 0o111) === 0) chmodSync(helper, 0o755)
  }
}
