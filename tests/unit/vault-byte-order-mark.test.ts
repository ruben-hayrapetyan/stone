/**
 * A note that starts with a byte-order mark, as older Windows Notepad and some exporters write, is read and changed
 * as the same note without one, and keeps its mark (PROGRESS.md decision 284). The mark reached every reader as an
 * invisible first character: the first line's heading was no heading, a search for `^# Old` missed it, and a
 * frontmatter block after it was no frontmatter to a tag rename. A temporary vault.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Vault } from '../../src/main/vault/store'

const MARK = '\uFEFF'
const GARDEN = ['---', 'tags:', '  - garden', '---', '', '#garden notes on [[Old]]', ''].join('\n')
const FILES: Record<string, string> = {
  'Garden.md': GARDEN,
  'Old.md': '# Old\n',
  'Tasks.md': '# Tasks\n\n- [ ] first\n'
}

const roots: string[] = []
const vaults: Vault[] = []

async function openVault(marked: boolean): Promise<{ vault: Vault; read: (rel: string) => string }> {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-byte-order-mark-'))
  for (const [rel, text] of Object.entries(FILES)) fs.writeFileSync(path.join(root, rel), marked ? MARK + text.replace(/\n/g, '\r\n') : text)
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

/** The change made to a plain vault and to one whose notes have the mark and Windows endings, and the note it changed. */
async function bothWays(change: (vault: Vault) => Promise<unknown>, rel: string): Promise<{ plain: string; marked: string }> {
  const plain = await openVault(false)
  await change(plain.vault)
  const marked = await openVault(true)
  await change(marked.vault)
  return { plain: plain.read(rel), marked: marked.read(rel) }
}

const asWindowsWrites = (text: string): string => MARK + text.replace(/\n/g, '\r\n')

describe('a note that starts with a byte-order mark (decision 284)', () => {
  it('reaches the editor without it', async () => {
    const { vault } = await openVault(true)
    expect((await vault.getNote('Old.md'))?.content).toBe('# Old\n')
  })

  it('is found by a search anchored at its first line', async () => {
    const { vault } = await openVault(true)
    expect((await vault.search('^# Old', { regex: true })).map((hit) => hit.relPath)).toEqual(['Old.md'])
  })

  it('keeps its mark when the editor saves it', async () => {
    const { plain, marked } = await bothWays((vault) => vault.saveNote('Old.md', '# Old\n\nmore\n'), 'Old.md')
    expect(plain).toBe('# Old\n\nmore\n')
    expect(marked).toBe(asWindowsWrites(plain))
  })

  it('renames a tag in its frontmatter', async () => {
    const { plain, marked } = await bothWays((vault) => vault.renameTag('garden', 'yard'), 'Garden.md')
    expect(plain).toBe(GARDEN.replace('  - garden', '  - yard').replace('#garden notes', '#yard notes'))
    expect(marked).toBe(asWindowsWrites(plain))
  })

  it('keeps its mark through a link rename, a line change, a replace and an added task', async () => {
    const changes: [(vault: Vault) => Promise<unknown>, string][] = [
      [(vault) => vault.renameNote('Old.md', 'New'), 'Garden.md'],
      [(vault) => vault.replaceLine('Tasks.md', 2, '- [x] first'), 'Tasks.md'],
      [(vault) => vault.replaceAll('notes', 'beds'), 'Garden.md'],
      [(vault) => vault.appendTask('', '- [ ] second'), 'Tasks.md']
    ]
    for (const [change, rel] of changes) {
      const { plain, marked } = await bothWays(change, rel)
      expect(marked).toBe(asWindowsWrites(plain))
    }
  })
})
