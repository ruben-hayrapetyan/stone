/**
 * A note's comments go with it when it is renamed or moved (PROGRESS.md decision 268), as its versions do (decision
 * 160). Comments are kept by the note's path, and a rename left them under the old one: the Comments panel of the
 * renamed note showed none, and they came back only if the note took its old name again. A temporary vault.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { addComment, listComments } from '../../src/main/comments'
import { Vault } from '../../src/main/vault/store'

let root: string
let vault: Vault

const bodies = async (relPath: string): Promise<string[]> => (await listComments(root, relPath)).map((comment) => comment.body)

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-comments-'))
  fs.mkdirSync(path.join(root, 'Projects'))
  fs.writeFileSync(path.join(root, 'Projects', 'Plan.md'), '# Plan\n\nShip it.\n')
  fs.writeFileSync(path.join(root, 'Other.md'), '# Other\n')
  vault = new Vault()
  await vault.open(root)
  await addComment(root, 'Projects/Plan.md', 'Ship it.', 'When?')
  await addComment(root, 'Other.md', 'Other', 'Stays put.')
})

afterEach(async () => {
  await vault.close()
  fs.rmSync(root, { recursive: true, force: true })
})

describe("a note's comments (decision 268)", () => {
  it('go with it when it is renamed', async () => {
    await vault.renameNote('Projects/Plan.md', 'Roadmap')
    expect(await bodies('Projects/Roadmap.md')).toEqual(['When?'])
    expect(await bodies('Projects/Plan.md')).toEqual([])
    expect(await bodies('Other.md')).toEqual(['Stays put.'])
  })

  it('go with it when it is moved to another folder', async () => {
    await vault.moveNote('Projects/Plan.md', '')
    expect(await bodies('Plan.md')).toEqual(['When?'])
  })

  it('go with it when its folder is renamed', async () => {
    await vault.renameFolder('Projects', 'Work')
    expect(await bodies('Work/Plan.md')).toEqual(['When?'])
    expect(await bodies('Other.md')).toEqual(['Stays put.'])
  })
})
