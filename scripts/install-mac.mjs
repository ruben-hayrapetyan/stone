#!/usr/bin/env node
/**
 * Build Stone from this checkout and install it as /Applications/Stone.app.
 *
 * Signed with the same identity as a release, so a permission macOS granted
 * the installed copy (calendar access) survives the next install. The old app
 * goes to the Trash, and nothing is replaced until the new one is built and
 * its signature checked.
 *
 *   npm run install:mac
 */

import { spawnSync } from 'node:child_process'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { builtApp, packArgs, replaceApp } from './lib/install-app.mjs'
import { resolveIdentity, UNSIGNED_WARNING } from './lib/mac-identity.mjs'
import { verifyApp } from './lib/verify-mac-signature.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const TARGET = '/Applications/Stone.app'
const TRASH = path.join(os.homedir(), '.Trash')

function fail(message) {
  console.error(`\n  ✗ ${message}\n`)
  process.exit(1)
}

function run(command, args, env = {}) {
  const result = spawnSync(command, args, { cwd: ROOT, stdio: 'inherit', env: { ...process.env, ...env } })
  if (result.status !== 0) fail(`\`${command} ${args.join(' ')}\` exited with ${result.status}`)
}

const isRunning = () => spawnSync('pgrep', ['-x', 'Stone']).status === 0

/** Ask Stone to quit as a person would, so it saves; never forced. */
function quitStone() {
  spawnSync('osascript', ['-e', 'tell application id "com.stone.app" to quit'])
  for (let waited = 0; waited < 30_000; waited += 250) {
    if (!isRunning()) return
    spawnSync('sleep', ['0.25'])
  }
  fail('Stone did not quit within 30 seconds (an unsaved change asking first?). Nothing was replaced.')
}

if (process.platform !== 'darwin') fail('This installs the macOS app, so it runs on macOS.')
if (!resolveIdentity()) {
  console.error(UNSIGNED_WARNING)
  fail('No signing identity. An unsigned copy would lose its permissions on every install.')
}

const arch = os.arch()
console.log('\n▸ Building')
run('npm', ['run', 'build'])
console.log(`\n▸ Packaging and signing for ${arch}`)
run('npx', ['electron-builder', ...packArgs(arch)], { CSC_IDENTITY_AUTO_DISCOVERY: 'false' })

const built = builtApp(path.join(ROOT, 'release'), arch)
if (!built) fail('electron-builder produced no app.')
const problems = verifyApp(built, 'built app')
if (problems.length > 0) fail(`The signature is not sound:\n    • ${problems.join('\n    • ')}`)

const wasRunning = isRunning()
if (wasRunning) {
  console.log('\n▸ Quitting Stone')
  quitStone()
}
const { backup } = replaceApp(built, TARGET, TRASH, new Date())
console.log(`\n  ✓ Installed ${TARGET}${backup ? `; the previous copy is in the Trash as ${path.basename(backup)}` : ''}`)
if (wasRunning) spawnSync('open', [TARGET])
