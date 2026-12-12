/**
 * Renaming a folder to a name differing only in case keeps every note in it (PROGRESS.md decision 279). On a
 * case-sensitive disk the folder note was renamed onto another note whose name it took but for the case, and that
 * note was gone. A Mac's disk cannot hold the two at once, so this runs where it can.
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

describe.skipIf(diskIgnoresCase())('renaming a folder to a name differing only in case (decision 279)', () => {
  const { dir, vault } = newSession()

  beforeAll(() => {
    writeVault(vault, { 'proj/proj.md': '# The folder note\n', 'proj/Proj.md': '# Another note\n' })
    ok(dir, 'launch', '--vault', vault)
  }, 120_000)

  afterAll(() => {
    ctl(dir, 'quit')
  })

  it('keeps the note whose name its folder note takes but for the case', async () => {
    ok(dir, 'eval', "window.stone.folders.rename('proj', 'Proj')")
    await until(() => fs.existsSync(path.join(vault, 'Proj')), Boolean, 5000)
    expect(fs.readFileSync(path.join(vault, 'Proj', 'Proj.md'), 'utf8')).toBe('# Another note\n')
    expect(fs.readFileSync(path.join(vault, 'Proj', 'proj.md'), 'utf8')).toBe('# The folder note\n')
  })
})
