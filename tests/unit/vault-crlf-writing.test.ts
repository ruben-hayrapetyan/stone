/**
 * A change Stone makes to a note with Windows line endings is the change it makes to the same note with plain ones,
 * and keeps the note's endings (PROGRESS.md decision 273). The writers read the file as it was: a line ending in
 * `\r` opened no code block and was no `tags:` key, so renaming a note rewrote a link inside a code block, and
 * renaming a tag renamed it in code but not in the frontmatter; linking a mention and a quick-added task each
 * left one line with a plain ending. A temporary vault.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Vault } from '../../src/main/vault/store'

const GARDEN = ['---', 'tags:', '  - garden', '---', '', '#garden notes on [[Old]]', '', '```', '#garden [[Old]]', '```', ''].join('\n')
const FILES: Record<string, string> = {
  'Garden.md': GARDEN,
  'Old.md': '# Old\n',
  'Tasks.md': '# Tasks\n\n- [ ] first\n',
  'Mention.md': 'Plans\n\nsee Old here\n'
}

const roots: string[] = []
const vaults: Vault[] = []

async function openWith(ending: '\n' | '\r\n'): Promise<{ vault: Vault; read: (rel: string) => string }> {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-crlf-writing-'))
  for (const [rel, text] of Object.entries(FILES)) fs.writeFileSync(path.join(root, rel), text.replace(/\n/g, ending))
  const vault = new Vault()
  await vault.open(root)
  roots.push(root)
  vaults.push(vault)
  return { vault, read: (rel) => fs.readFileSync(path.join(root, rel), 'utf8') }
}

afterEach(async () => {
  for (const vault of vaults.splice(0)) await vault.close()
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true })
})

/** The change made to a plain vault and to a Windows one, and the note it changed in each. */
async function bothWays(change: (vault: Vault) => Promise<unknown>, rel: string): Promise<{ plain: string; windows: string }> {
  const plain = await openWith('\n')
  await change(plain.vault)
  const windows = await openWith('\r\n')
  await change(windows.vault)
  return { plain: plain.read(rel), windows: windows.read(rel) }
}

describe('a change to a note with Windows line endings (decision 273)', () => {
  it('renames a note’s links outside code blocks only', async () => {
    const { plain, windows } = await bothWays((vault) => vault.renameNote('Old.md', 'New'), 'Garden.md')
    expect(plain).toBe(GARDEN.replace('notes on [[Old]]', 'notes on [[New]]'))
    expect(windows).toBe(plain.replace(/\n/g, '\r\n'))
  })

  it('renames a tag in the frontmatter and the text, and not in a code block', async () => {
    const { plain, windows } = await bothWays((vault) => vault.renameTag('garden', 'yard'), 'Garden.md')
    expect(plain).toBe(GARDEN.replace('  - garden', '  - yard').replace('#garden notes', '#yard notes'))
    expect(windows).toBe(plain.replace(/\n/g, '\r\n'))
  })

  it('links a mention, keeping the line’s ending', async () => {
    const { plain, windows } = await bothWays((vault) => vault.replaceLine('Mention.md', 2, 'see [[Old]] here'), 'Mention.md')
    expect(plain).toBe('Plans\n\nsee [[Old]] here\n')
    expect(windows).toBe(plain.replace(/\n/g, '\r\n'))
  })

  it('adds a quick-added task with the note’s line ending', async () => {
    const { plain, windows } = await bothWays((vault) => vault.appendTask('', '- [ ] second'), 'Tasks.md')
    expect(plain).toBe('# Tasks\n\n- [ ] first\n- [ ] second\n')
    expect(windows).toBe(plain.replace(/\n/g, '\r\n'))
  })
})
