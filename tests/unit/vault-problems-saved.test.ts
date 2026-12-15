import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as shared from '../../src/shared/problems'
import { Vault } from '../../src/main/vault/store'

/**
 * After a save, the Problems panel's list is found again. In 5,000 notes that read every note's text, 280 ms of the
 * main process after each pause in typing (PROGRESS.md decision 657, the fourth audit's long-sessions 7).
 */

vi.mock('../../src/shared/problems', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../src/shared/problems')>()
  return { ...real, noteProblems: vi.fn(real.noteProblems) }
})

const checked = vi.mocked(shared.noteProblems)

let root: string
let vault: Vault

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-problems-'))
  fs.writeFileSync(path.join(root, 'Home.md'), '# Home\n\nSee [[Plans#Soon]] and [[Nowhere]].\n')
  fs.writeFileSync(path.join(root, 'Plans.md'), '---\ntags: [work]\n---\n# Plans\n\n## Soon\n\nWords ^first\n')
  fs.writeFileSync(path.join(root, 'Other.md'), 'Plain words.\n')
  vault = new Vault()
  await vault.open(root)
})

afterEach(async () => {
  await vault.close()
  fs.rmSync(root, { recursive: true, force: true })
})

describe('the vault’s problems after a save (decision 657)', () => {
  it('checks only the note saved, when it changes no name, heading or block', async () => {
    expect(vault.problems([]).map((note) => note.relPath)).toEqual(['Home.md'])
    checked.mockClear()
    await vault.saveNote('Plans.md', '---\ntags: [work]\n---\n# Plans\n\n## Soon\n\nWords and more ^first\n')
    expect(vault.problems([]).map((note) => note.relPath)).toEqual(['Home.md'])
    expect(checked.mock.calls.map((call) => call[3])).toEqual(['Plans.md'])
  })

  it('checks every note when a save takes away a heading a link points at', async () => {
    vault.problems([])
    await vault.saveNote('Plans.md', '# Plans\n\nWords ^first\n')
    const home = vault.problems([]).find((note) => note.relPath === 'Home.md')
    expect(home?.problems.map((problem) => problem.message).join(' ')).toContain('Soon')
  })
})
