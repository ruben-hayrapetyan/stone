/**
 * The testable half of `npm run install:mac`: which app to package, and the
 * swap into /Applications. The swap copies the new app beside the old one
 * first, so a failed copy never leaves you with no Stone or half a Stone.
 */

import fs from 'node:fs'
import path from 'node:path'

const MAC_DIR = { arm64: 'mac-arm64', x64: 'mac' }

/**
 * electron-builder arguments for a plain .app for one chip. No DMG and no
 * universal binary, which is most of a release build's time, and no update
 * feed, so the installed copy never follows a release feed past your own code.
 */
export function packArgs(arch) {
  if (!(arch in MAC_DIR)) throw new Error(`Cannot package for ${arch}`)
  return ['--mac', 'dir', `--${arch}`, '--publish', 'never', '-c.publish=null']
}

/** The app electron-builder made for this chip, or null; never a leftover build for another. */
export function builtApp(releaseDir, arch) {
  const app = path.join(releaseDir, MAC_DIR[arch], 'Stone.app')
  return fs.existsSync(app) ? app : null
}

/** `Stone 2026-12-01.app`, counting up past names already in the folder. */
export function backupName(folder, date) {
  const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
  let name = `Stone ${day}.app`
  for (let n = 2; fs.existsSync(path.join(folder, name)); n++) name = `Stone ${day} ${n}.app`
  return name
}

/** Put `built` at `target`, moving what was there to `trash`. Returns where the old app went. */
export function replaceApp(built, target, trash, date) {
  if (!fs.existsSync(path.join(built, 'Contents', 'Info.plist'))) throw new Error(`${built} is not a complete app`)
  const staged = `${target}.installing`
  fs.rmSync(staged, { recursive: true, force: true })
  try {
    fs.cpSync(built, staged, { recursive: true, verbatimSymlinks: true })
    const backup = fs.existsSync(target) ? path.join(trash, backupName(trash, date)) : null
    if (backup) fs.renameSync(target, backup)
    fs.renameSync(staged, target)
    return { backup }
  } finally {
    fs.rmSync(staged, { recursive: true, force: true })
  }
}
