import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Vault } from '../../src/main/vault/store'

let root: string
let vault: Vault

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-mentions-'))
  const files: Record<string, string> = {
    'Second.md': '---\naliases: [Runner up]\n---\n# Two\n',
    'ByName.md': 'Intro\nSee Second for the rest.\n',
    'ByHeading.md': '  - about two, mostly\n',
    'ByAlias.md': 'The Runner up won.\n',
    'Linked.md': 'See [[Second]] and Second again.\n',
    'Inside.md': 'Seconds later, nothing.\n',
    'Hidden.md': '---\nsummary: Second\n---\nGo [[Alias Second|x]], `Second`, https://e.org/Second.\n```\nSecond\n```\n'
  }
  for (const [rel, text] of Object.entries(files)) fs.writeFileSync(path.join(root, rel), text)
  vault = new Vault()
  await vault.open(root)
})

afterEach(async () => {
  await vault.close()
  fs.rmSync(root, { recursive: true, force: true })
})

describe('unlinked mentions', () => {
  it('finds the notes that name this one by file name, heading or alias, at the line they name it on', async () => {
    const found = await vault.unlinkedMentions('Second.md')
    expect(found.map((m) => [m.relPath, m.line, m.text]).sort()).toEqual([
      ['ByAlias.md', 0, 'The Runner up won.'],
      ['ByHeading.md', 0, '- about two, mostly'],
      ['ByName.md', 1, 'See Second for the rest.']
    ])
  })

  it('looks in the text the vault already holds, reading no note from disk again (decision 652)', async () => {
    const reads = vi.spyOn(Vault.prototype as unknown as { readText: (p: string) => Promise<string> }, 'readText')
    const found = await vault.unlinkedMentions('Second.md')
    expect(found).toHaveLength(3)
    expect(reads).not.toHaveBeenCalled()
    reads.mockRestore()
  })

  it('passes over a name in the frontmatter, code, a web address or another link (decision 217)', async () => {
    const found = await vault.unlinkedMentions('Second.md')
    expect(found.map((m) => m.relPath)).not.toContain('Hidden.md')
  })
})
