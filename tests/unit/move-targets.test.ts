import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { moveChoices, moveTarget, VAULT_ROOT } from '../../src/renderer/src/lib/move-targets'

const folders = ['Projects', 'Archive', 'Projects/2027']

describe('moveChoices', () => {
  it('offers the vault root and every folder but the one the note is in, in order', () => {
    expect(moveChoices(folders, 'Projects/Plan.md')).toEqual([VAULT_ROOT, 'Archive', 'Projects/2027'])
  })

  it('leaves out the vault root for a note already there', () => {
    expect(moveChoices(folders, 'Top.md')).toEqual(['Archive', 'Projects', 'Projects/2027'])
  })
})

describe('moveChoices, for several rows at once', () => {
  it('offers the vault root and every folder, since the rows may come from anywhere', () => {
    expect(moveChoices(folders, null)).toEqual([VAULT_ROOT, 'Archive', 'Projects', 'Projects/2027'])
  })
})

describe('moveTarget', () => {
  it('reads a chosen folder', () => {
    expect(moveTarget('Projects/2027')).toEqual({ folder: 'Projects/2027' })
  })

  it('reads the vault root, by its name or a slash', () => {
    expect(moveTarget(VAULT_ROOT)).toEqual({ folder: '' })
    expect(moveTarget('/')).toEqual({ folder: '' })
  })

  it('takes a new folder path, without stray slashes', () => {
    expect(moveTarget(' /Archive/2026/ ')).toEqual({ folder: 'Archive/2026' })
  })

  it('refuses a folder name that couldn’t be made, saying why', () => {
    expect(moveTarget('Archive/Q#1')).toEqual({ error: 'A name can’t contain #: a link uses it to point at a heading.' })
    expect(moveTarget('a//b')).toEqual({ error: 'A folder needs a name.' })
  })

  it('gives nothing for a cancelled or empty answer', () => {
    expect(moveTarget(null)).toBeNull()
    expect(moveTarget('  ')).toBeNull()
  })
})

describe('moveChoices and moveTarget, for any folders', () => {
  it('read each offered choice back as a folder other than the note’s own', () => {
    const name = fc.stringMatching(/^[A-Za-z0-9][A-Za-z0-9 ]{0,8}$/).map((n) => n.trim()).filter((n) => n !== '')
    const folderPath = fc.array(name, { minLength: 1, maxLength: 3 }).map((parts) => parts.join('/'))
    fc.assert(
      fc.property(fc.uniqueArray(folderPath, { maxLength: 8 }), fc.option(folderPath, { nil: '' }), (all, here) => {
        const relPath = here ? `${here}/Note.md` : 'Note.md'
        for (const choice of moveChoices(all, relPath)) {
          const target = moveTarget(choice)
          expect(target).not.toBeNull()
          expect(target).not.toHaveProperty('error')
          expect((target as { folder: string }).folder).not.toBe(here)
        }
      })
    )
  })
})
