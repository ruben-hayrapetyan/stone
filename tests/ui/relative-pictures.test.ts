/**
 * A picture linked from its note's folder follows a folder renamed and a note moved (third audit, files-search 3).
 * Renaming `Attachments` left `![p](../Attachments/pic.png)` in Notes/Pic.md showing "Missing", and moving
 * Projects/Deep/Rel.md to Notes left `![p](../../Attachments/pic.png)`, which from Notes climbs out of the vault.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Attachments/pic.png': 'png',
    'Notes/Pic.md': '# Pic\n\nRelative: ![p](../Attachments/pic.png)\nFrom the root: ![q](Attachments/pic.png)\n',
    'Projects/Deep/Rel.md': '# Rel\n\n![p](../../Attachments/pic.png)\n![b](img/beside.png)\n',
    'Projects/Deep/img/beside.png': 'png'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const read = (relPath: string): string => fs.readFileSync(path.join(vault, relPath), 'utf8')

describe('a picture linked from its note’s folder (third audit, files-search 3)', () => {
  it('follows its note when the note moves', () => {
    ok(dir, 'eval', "window.stone.notes.move('Projects/Deep/Rel.md', 'Notes')")
    expect(read('Notes/Rel.md')).toBe('# Rel\n\n![p](../Attachments/pic.png)\n![b](../Projects/Deep/img/beside.png)\n')
  })

  it('follows its folder when the folder is renamed', () => {
    ok(dir, 'eval', "window.stone.folders.rename('Attachments', 'Media')")
    expect(read('Notes/Pic.md')).toBe(
      '# Pic\n\nRelative: ![p](../Media/pic.png)\nFrom the root: ![q](Media/pic.png)\n'
    )
    expect(read('Notes/Rel.md')).toContain('![p](../Media/pic.png)')
  })
})
