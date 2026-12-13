/**
 * An open note renamed by case outside Stone stays open under its new name (PROGRESS.md decision 450). Renamed in
 * Finder or a shell, `Rome.md` to `rome.md`, or its folder `trips` to `Trips`, the note is the same file under a new
 * name, and its tab said it was deleted on disk, kept the old name, and stopped saving. Its tab now follows it, as it
 * follows a rename made in Stone. A Mac's disk reads both names as one file, so this runs where it can.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

function diskIgnoresCase(): boolean {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-case-'))
  fs.writeFileSync(path.join(dir, 'a'), '')
  const ignores = fs.existsSync(path.join(dir, 'A'))
  fs.rmSync(dir, { recursive: true, force: true })
  return ignores
}

describe.runIf(diskIgnoresCase())('an open note renamed by case outside Stone (decision 450)', () => {
  const { dir, vault } = newSession()

  beforeAll(() => {
    writeVault(vault, { 'Rome.md': '# Rome\n', 'trips/Keep.md': '# Keep\n', 'Home.md': '# Home\n' })
    ok(dir, 'launch', '--vault', vault)
  }, 120_000)

  afterAll(() => {
    ctl(dir, 'quit')
  })

  const active = (): string => ok(dir, 'state', 'activeRelPath').activeRelPath as string
  const deleted = (): boolean => ok(dir, 'eval', "Boolean(document.querySelector('.note__deleted'))").value as boolean

  it('stays open under its new name, not marked deleted', async () => {
    ok(dir, 'call', 'openNote', '"Rome.md"')
    await until(active, (relPath) => relPath === 'Rome.md')
    fs.renameSync(path.join(vault, 'Rome.md'), path.join(vault, 'rome.md'))
    await until(active, (relPath) => relPath === 'rome.md', 8000)
    await new Promise((resolve) => setTimeout(resolve, 1000))
    expect(deleted()).toBe(false)
  })

  it('stays open under its new path when its folder is renamed', async () => {
    ok(dir, 'call', 'openNote', '"trips/Keep.md"')
    await until(active, (relPath) => relPath === 'trips/Keep.md')
    fs.renameSync(path.join(vault, 'trips'), path.join(vault, 'Trips'))
    await until(active, (relPath) => relPath === 'Trips/Keep.md', 8000)
    await new Promise((resolve) => setTimeout(resolve, 1000))
    expect(deleted()).toBe(false)
  })
})
