/**
 * A folder named in Settings is saved trimmed, part by part (PROGRESS.md decision 446). The field saved the folder
 * as typed, so ` Inbox ` pasted with a space made a folder of that name beside Inbox, and every new note went there.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { folderSetting } from '../../src/shared/file-names'

describe('folderSetting (decision 446)', () => {
  it('trims each part of the folder', () => {
    expect(folderSetting(' Inbox ')).toBe('Inbox')
    expect(folderSetting(' Daily notes / Inbox ')).toBe('Daily notes/Inbox')
  })

  it('drops the empty parts a slash at either end or two together leave, and a part that is only a dot', () => {
    expect(folderSetting('/Inbox/')).toBe('Inbox')
    expect(folderSetting('Notes//Inbox')).toBe('Notes/Inbox')
    expect(folderSetting('./Inbox/.')).toBe('Inbox')
  })

  it('keeps the spaces inside a part, and a name as written', () => {
    expect(folderSetting('Daily notes')).toBe('Daily notes')
    expect(folderSetting('Web clips/2026')).toBe('Web clips/2026')
  })

  it('keeps a step up, which the vault refuses where it would leave the vault', () => {
    expect(folderSetting('../Elsewhere')).toBe('../Elsewhere')
  })

  it('leaves nothing of a folder that is only spaces and slashes', () => {
    expect(folderSetting('  /  ')).toBe('')
  })
})

describe('folderSetting, for any folder typed', () => {
  it('gives parts that have no space at either end and are never empty, and changes a clean folder not at all', () => {
    fc.assert(
      fc.property(fc.array(fc.stringMatching(/^[ a-z./]{0,6}$/), { maxLength: 4 }), (parts) => {
        const folder = folderSetting(parts.join('/'))
        for (const part of folder ? folder.split('/') : []) {
          expect(part).toBe(part.trim())
          expect(['', '.']).not.toContain(part)
        }
        expect(folderSetting(folder)).toBe(folder)
      })
    )
  })
})
