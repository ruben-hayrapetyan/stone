import path from 'node:path'
import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { isIgnored, skippedInVault } from '../../src/main/vault/skip-list'

/**
 * The folders and files Stone passes over. The watcher tested every folder of
 * the full path, the ones above the vault included, so a vault kept under a
 * folder named like one of these was never watched (PROGRESS.md decision 128).
 */

describe('the names Stone passes over', () => {
  it.each(['.git', '.stone', '.obsidian', '.trash', '.Trash', '.smart-env', 'node_modules', '.DS_Store', '__pycache__'])(
    'passes over %s',
    (name) => expect(isIgnored(name)).toBe(true)
  )

  it.each(['.Note.md.icloud', '~$Report.docx', 'draft.md.tmp', 'Note.md.crswap'])('passes over the sync placeholder %s', (name) =>
    expect(isIgnored(name)).toBe(true)
  )

  it.each(['Notes', 'Projects', 'tmp', 'node_modules_old', 'Note.md'])('keeps %s', (name) => expect(isIgnored(name)).toBe(false))
})

describe('what the watcher passes over in a vault', () => {
  const vault = path.join('/', 'Users', 'me', 'notes.tmp', 'node_modules', 'Vault')
  const inVault = (...parts: string[]): string => path.join(vault, ...parts)

  it('watches a note in a vault kept under folders Stone would pass over inside one', () => {
    expect(skippedInVault(vault, inVault('One.md'))).toBe(false)
    expect(skippedInVault(vault, inVault('Deep', 'Two.md'))).toBe(false)
  })

  it('watches the vault folder itself', () => {
    expect(skippedInVault(vault, vault)).toBe(false)
  })

  it('passes over such folders inside the vault, and what is in them', () => {
    expect(skippedInVault(vault, inVault('.git'))).toBe(true)
    expect(skippedInVault(vault, inVault('.git', 'HEAD'))).toBe(true)
    expect(skippedInVault(vault, inVault('Code', 'node_modules', 'Read me.md'))).toBe(true)
  })

  it('passes over a sync placeholder inside the vault', () => {
    expect(skippedInVault(vault, inVault('Deep', 'draft.md.tmp'))).toBe(true)
  })
})

describe('what the watcher passes over, for any folders above the vault', () => {
  const folderName = fc.oneof(
    fc.constantFrom('.git', '.stone', 'node_modules', '__pycache__', 'notes.tmp', '.Trash', 'Notes', 'Work', 'tmp'),
    fc.stringMatching(/^[A-Za-z0-9 ._-]{1,12}$/).filter((name) => name !== '.' && name !== '..')
  )
  const folders = fc.array(folderName, { maxLength: 5 })

  it('decides by the folders inside the vault alone', () => {
    fc.assert(
      fc.property(folders, folders, fc.array(folderName, { minLength: 1, maxLength: 4 }), (aboveOne, aboveTwo, inside) => {
        const one = path.join('/', ...aboveOne, 'Vault')
        const two = path.join('/', ...aboveTwo, 'Vault')
        expect(skippedInVault(one, path.join(one, ...inside))).toBe(skippedInVault(two, path.join(two, ...inside)))
      })
    )
  })

  it('never passes over a path whose folders inside the vault are all kept', () => {
    const kept = folderName.filter((name) => !isIgnored(name))
    fc.assert(
      fc.property(folders, fc.array(kept, { minLength: 1, maxLength: 4 }), (above, inside) => {
        const vault = path.join('/', ...above, 'Vault')
        expect(skippedInVault(vault, path.join(vault, ...inside))).toBe(false)
      })
    )
  })
})
