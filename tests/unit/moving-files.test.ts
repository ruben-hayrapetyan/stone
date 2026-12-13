/**
 * An open code or text file follows its folder when the folder is renamed or moved in Stone, as a note does
 * (PROGRESS.md decision 467). Such a file is open by its whole path, `doc:/vault/Proj/tool.py`, which a move given as
 * vault paths passed by, so its tab kept the old path and its typing could not be saved, with a message blaming
 * something outside.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { movingFiles } from '../../src/renderer/src/lib/retarget'
import { movePath } from '@shared/path-move'

const VAULT = 'doc:/Users/me/Vault/'
const renamed = movingFiles(movePath({ kind: 'folder', from: 'Proj', to: 'Project' }), VAULT)

describe('a move, for what is open by its whole path (decision 467)', () => {
  it('carries a file inside the moved folder, at any depth', () => {
    expect(renamed('doc:/Users/me/Vault/Proj/tool.py')).toBe('doc:/Users/me/Vault/Project/tool.py')
    expect(renamed('doc:/Users/me/Vault/Proj/src/lib.rs')).toBe('doc:/Users/me/Vault/Project/src/lib.rs')
  })

  it('leaves a file elsewhere in the vault, and one in a folder whose name only begins the same way', () => {
    expect(renamed('doc:/Users/me/Vault/Other/tool.py')).toBe('doc:/Users/me/Vault/Other/tool.py')
    expect(renamed('doc:/Users/me/Vault/Proj old/tool.py')).toBe('doc:/Users/me/Vault/Proj old/tool.py')
  })

  it('leaves a library document outside the vault, though its folder is named alike', () => {
    expect(renamed('doc:/Users/me/Papers/Proj/paper.pdf')).toBe('doc:/Users/me/Papers/Proj/paper.pdf')
  })

  it('still carries notes, which are named by their vault paths', () => {
    expect(renamed('Proj/About.md')).toBe('Project/About.md')
    expect(renamed('Home.md')).toBe('Home.md')
  })

  it('carries notes alone when no vault is open', () => {
    const noVault = movingFiles(movePath({ kind: 'folder', from: 'Proj', to: 'Project' }), null)
    expect(noVault('Proj/About.md')).toBe('Project/About.md')
    expect(noVault('doc:/Users/me/Vault/Proj/tool.py')).toBe('doc:/Users/me/Vault/Proj/tool.py')
  })
})

describe('a move, for what is open by its whole path, for any path', () => {
  it('carries a file in the vault exactly as it carries the same path as a note', () => {
    const segment = fc.constantFrom('Proj', 'Project', 'src', 'Proj old', 'a.py')
    const move = movePath({ kind: 'folder', from: 'Proj', to: 'Project' })
    fc.assert(
      fc.property(fc.array(segment, { minLength: 1, maxLength: 4 }), (parts) => {
        const relPath = parts.join('/')
        expect(movingFiles(move, VAULT)(`${VAULT}${relPath}`)).toBe(`${VAULT}${move(relPath)}`)
      })
    )
  })
})
