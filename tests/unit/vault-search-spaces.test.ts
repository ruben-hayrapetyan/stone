/**
 * The vault search looks for its query as typed, spaces and all (PROGRESS.md decision 275). It trimmed the query
 * and made every run of spaces in it one, so a regular expression for a nested list item, `^    - `, looked for
 * `^ -`, and Replace all un-indented the wrong lines, or left two spaces where the pattern's last one was trimmed.
 * A `path:`, `file:` or `tag:` is still taken out, with the spaces around it. A temporary vault.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Vault } from '../../src/main/vault/store'

let root: string
let vault: Vault

const LIST = '# List\n\n- top\n    - nested\n - odd\n    - also nested\n'

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-search-spaces-'))
  fs.mkdirSync(path.join(root, 'Projects'))
  fs.writeFileSync(path.join(root, 'List.md'), LIST)
  fs.writeFileSync(path.join(root, 'Projects', 'Typo.md'), '# Typo\n\nShip  it, then ship it.\n')
  vault = new Vault()
  await vault.open(root)
})

afterEach(async () => {
  await vault.close()
  fs.rmSync(root, { recursive: true, force: true })
})

const read = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8')

/** The matched text of each row, per note. */
async function rows(query: string, regex = false): Promise<Record<string, string[]>> {
  const hits = await vault.search(query, { regex })
  return Object.fromEntries(hits.filter((hit) => hit.count > 0).map((hit) => [hit.relPath, hit.matches.map((match) => match.matched)]))
}

describe('a search with spaces in it (decision 275)', () => {
  it('finds a regular expression’s spaces as written', async () => {
    expect(await rows('^    - ', true)).toEqual({ 'List.md': ['    - ', '    - '] })
  })

  it('replaces only what the expression finds, its last space and all', async () => {
    await vault.replaceAll('^    - ', '  - ', { regex: true })
    expect(read('List.md')).toBe('# List\n\n- top\n  - nested\n - odd\n  - also nested\n')
  })

  it('finds two spaces in plain text as two', async () => {
    expect(await rows('Ship  it')).toEqual({ 'Projects/Typo.md': ['Ship  it'] })
  })

  it('still takes out a path, with the spaces around it', async () => {
    expect(await rows('path:projects ship  it')).toEqual({ 'Projects/Typo.md': ['Ship  it'] })
    expect(await rows('path:list ^    - ', true)).toEqual({ 'List.md': ['    - ', '    - '] })
    expect(await rows('Ship path:projects  it')).toEqual({ 'Projects/Typo.md': ['ship it'] })
  })
})
