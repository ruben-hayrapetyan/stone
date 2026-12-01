import fc from 'fast-check'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { backupName, builtApp, packArgs, replaceApp } from '../../scripts/lib/install-app.mjs'

let root: string
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-install-'))
})
afterEach(() => {
  fs.chmodSync(root, 0o755)
  fs.rmSync(root, { recursive: true, force: true })
})

/** A folder shaped like an app bundle, with a file that says which build it is. */
function makeApp(at: string, build: string): string {
  fs.mkdirSync(path.join(at, 'Contents', 'MacOS'), { recursive: true })
  fs.writeFileSync(path.join(at, 'Contents', 'Info.plist'), '<plist/>')
  fs.writeFileSync(path.join(at, 'Contents', 'MacOS', 'Stone'), build)
  fs.symlinkSync('MacOS/Stone', path.join(at, 'Contents', 'Current'))
  return at
}
const buildOf = (app: string): string => fs.readFileSync(path.join(app, 'Contents', 'MacOS', 'Stone'), 'utf8')
const day = new Date(2026, 11, 1, 9, 30)

describe('packArgs', () => {
  it('packages a plain app for this Mac’s chip, with no update feed', () => {
    expect(packArgs('arm64')).toEqual(['--mac', 'dir', '--arm64', '--publish', 'never', '-c.publish=null'])
    expect(packArgs('x64')).toEqual(['--mac', 'dir', '--x64', '--publish', 'never', '-c.publish=null'])
  })

  it('refuses a chip electron-builder does not package for the Mac', () => {
    expect(() => packArgs('ia32')).toThrow('Cannot package for ia32')
  })
})

describe('builtApp', () => {
  it('finds the app electron-builder made for the chip', () => {
    const app = makeApp(path.join(root, 'mac-arm64', 'Stone.app'), 'new')
    expect(builtApp(root, 'arm64')).toBe(app)
    makeApp(path.join(root, 'mac', 'Stone.app'), 'intel')
    expect(builtApp(root, 'x64')).toBe(path.join(root, 'mac', 'Stone.app'))
  })

  it('does not take an older build made for another chip', () => {
    makeApp(path.join(root, 'mac-universal', 'Stone.app'), 'old')
    expect(builtApp(root, 'arm64')).toBeNull()
  })

  it('finds nothing in a release folder that does not exist yet', () => {
    expect(builtApp(path.join(root, 'missing'), 'arm64')).toBeNull()
  })
})

describe('backupName', () => {
  it('names the replaced app by the day it was replaced', () => {
    expect(backupName(root, day)).toBe('Stone 2026-12-01.app')
  })

  it('counts up rather than reuse a name already in the Trash', () => {
    fs.mkdirSync(path.join(root, 'Stone 2026-12-01.app'))
    expect(backupName(root, day)).toBe('Stone 2026-12-01 2.app')
    fs.mkdirSync(path.join(root, 'Stone 2026-12-01 2.app'))
    expect(backupName(root, day)).toBe('Stone 2026-12-01 3.app')
  })
})

describe('replaceApp', () => {
  let trash: string
  let target: string
  beforeEach(() => {
    trash = path.join(root, 'Trash')
    fs.mkdirSync(trash)
    fs.mkdirSync(path.join(root, 'Applications'))
    target = path.join(root, 'Applications', 'Stone.app')
  })

  it('moves the installed app to the Trash unchanged and puts the new one in its place', () => {
    makeApp(target, 'old')
    const built = makeApp(path.join(root, 'release', 'Stone.app'), 'new')
    expect(replaceApp(built, target, trash, day)).toEqual({ backup: path.join(trash, 'Stone 2026-12-01.app') })
    expect(buildOf(target)).toBe('new')
    expect(buildOf(path.join(trash, 'Stone 2026-12-01.app'))).toBe('old')
    expect(fs.readlinkSync(path.join(target, 'Contents', 'Current'))).toBe('MacOS/Stone')
    expect(buildOf(built)).toBe('new')
    expect(fs.readdirSync(path.join(root, 'Applications'))).toEqual(['Stone.app'])
  })

  it('installs where nothing was installed, with nothing moved to the Trash', () => {
    const built = makeApp(path.join(root, 'release', 'Stone.app'), 'new')
    expect(replaceApp(built, target, trash, day)).toEqual({ backup: null })
    expect(buildOf(target)).toBe('new')
    expect(fs.readdirSync(trash)).toEqual([])
  })

  it('keeps the first backup when it installs twice in a day', () => {
    makeApp(target, 'first')
    replaceApp(makeApp(path.join(root, 'a', 'Stone.app'), 'second'), target, trash, day)
    replaceApp(makeApp(path.join(root, 'b', 'Stone.app'), 'third'), target, trash, day)
    expect(buildOf(path.join(trash, 'Stone 2026-12-01.app'))).toBe('first')
    expect(buildOf(path.join(trash, 'Stone 2026-12-01 2.app'))).toBe('second')
    expect(buildOf(target)).toBe('third')
  })

  it('leaves the installed app alone when the build is missing or not a whole app', () => {
    makeApp(target, 'old')
    expect(() => replaceApp(path.join(root, 'nothing.app'), target, trash, day)).toThrow('not a complete app')
    fs.mkdirSync(path.join(root, 'half.app', 'Contents'), { recursive: true })
    expect(() => replaceApp(path.join(root, 'half.app'), target, trash, day)).toThrow('not a complete app')
    expect(buildOf(target)).toBe('old')
    expect(fs.readdirSync(trash)).toEqual([])
  })

  it('leaves the installed app alone, and no half copy beside it, when the copy fails', () => {
    makeApp(target, 'old')
    const built = makeApp(path.join(root, 'release', 'Stone.app'), 'new')
    fs.chmodSync(path.join(built, 'Contents', 'MacOS', 'Stone'), 0o000)
    expect(() => replaceApp(built, target, trash, day)).toThrow()
    expect(buildOf(target)).toBe('old')
    expect(fs.readdirSync(path.join(root, 'Applications'))).toEqual(['Stone.app'])
    fs.chmodSync(path.join(built, 'Contents', 'MacOS', 'Stone'), 0o644)
  })

  it('leaves the installed app alone, and no half copy beside it, when it cannot reach the Trash', () => {
    makeApp(target, 'old')
    const built = makeApp(path.join(root, 'release', 'Stone.app'), 'new')
    expect(() => replaceApp(built, target, path.join(root, 'no-trash'), day)).toThrow()
    expect(buildOf(target)).toBe('old')
    expect(fs.readdirSync(path.join(root, 'Applications'))).toEqual(['Stone.app'])
  })
})

describe('replaceApp, for any installed app and build', () => {
  const contents = fc.dictionary(fc.stringMatching(/^[a-z]{1,8}$/), fc.string({ maxLength: 40 }), { maxKeys: 5 })

  it('ends with the build installed and every file of the old app intact in the Trash', () => {
    fc.assert(
      fc.property(contents, contents, (oldFiles, newFiles) => {
        const at = fs.mkdtempSync(path.join(root, 'run-'))
        const trash = path.join(at, 'Trash')
        fs.mkdirSync(trash)
        const target = makeApp(path.join(at, 'Stone.app'), 'old')
        for (const [name, text] of Object.entries(oldFiles)) fs.writeFileSync(path.join(target, 'Contents', `${name}.txt`), text)
        const built = makeApp(path.join(at, 'release', 'Stone.app'), 'new')
        for (const [name, text] of Object.entries(newFiles)) fs.writeFileSync(path.join(built, 'Contents', `${name}.txt`), text)

        const { backup } = replaceApp(built, target, trash, day)

        for (const [name, text] of Object.entries(oldFiles)) expect(fs.readFileSync(path.join(backup!, 'Contents', `${name}.txt`), 'utf8')).toBe(text)
        for (const [name, text] of Object.entries(newFiles)) expect(fs.readFileSync(path.join(target, 'Contents', `${name}.txt`), 'utf8')).toBe(text)
        expect(buildOf(target)).toBe('new')
        expect(buildOf(backup!)).toBe('old')
      }),
      { numRuns: 30 }
    )
  })
})
