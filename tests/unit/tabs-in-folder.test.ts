/**
 * What a folder sent to the trash takes with it among the open tabs (PROGRESS.md decision 476). A note is open by its
 * vault path and a code or text file by its whole path, `doc:/vault/Proj/tool.py`, which the folder's own path passed
 * by, so the file's tab stayed open on a file in the trash, and its typing failed with a message blaming something
 * outside Stone.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { inFolder } from '../../src/renderer/src/lib/retarget'

const VAULT = 'doc:/Users/me/Vault/'

describe('inFolder (decision 476)', () => {
  it('holds a note at any depth inside the folder', () => {
    expect(inFolder('Proj/Plan.md', 'Proj', VAULT)).toBe(true)
    expect(inFolder('Proj/Deep/Plan.md', 'Proj', VAULT)).toBe(true)
  })

  it('holds a code or text file open by its whole path inside the folder in the vault', () => {
    expect(inFolder('doc:/Users/me/Vault/Proj/tool.py', 'Proj', VAULT)).toBe(true)
    expect(inFolder('doc:/Users/me/Vault/Proj/src/main.c', 'Proj', VAULT)).toBe(true)
    expect(inFolder('doc:/Users/me/Vault/Work/Proj/tool.py', 'Work/Proj', VAULT)).toBe(true)
  })

  it('leaves out what is beside the folder, or in one whose name starts the same', () => {
    expect(inFolder('Proj.md', 'Proj', VAULT)).toBe(false)
    expect(inFolder('Proj old/Plan.md', 'Proj', VAULT)).toBe(false)
    expect(inFolder('doc:/Users/me/Vault/Proj old/tool.py', 'Proj', VAULT)).toBe(false)
    expect(inFolder('doc:/Users/me/Vault/tool.py', 'Proj', VAULT)).toBe(false)
  })

  it('leaves out a library document outside the vault, whatever its folder is called', () => {
    expect(inFolder('doc:/Users/me/Library/Proj/paper.pdf', 'Proj', VAULT)).toBe(false)
  })

  it('holds notes alone when no vault is open', () => {
    expect(inFolder('Proj/Plan.md', 'Proj', null)).toBe(true)
    expect(inFolder('doc:/Users/me/Vault/Proj/tool.py', 'Proj', null)).toBe(false)
  })
})

describe('inFolder, for any folder and file', () => {
  const segment = fc.stringMatching(/^[A-Za-z0-9 ]{1,8}$/).filter((name) => name.trim() === name && name !== '')
  it('holds a file under the folder, by vault path or whole path alike, and not one under another folder', () => {
    fc.assert(
      fc.property(segment, segment, segment, (folder, other, file) => {
        expect(inFolder(`${folder}/${file}.md`, folder, VAULT)).toBe(true)
        expect(inFolder(`${VAULT}${folder}/${file}.py`, folder, VAULT)).toBe(true)
        expect(inFolder(`${other}/${file}.md`, folder, VAULT)).toBe(other === folder)
        expect(inFolder(`${VAULT}${other}/${file}.py`, folder, VAULT)).toBe(other === folder)
      })
    )
  })
})
