/**
 * Whole-word search finds a word in any alphabet, and not inside a longer word (PROGRESS.md decision 274). It
 * wrapped the query in `\b`, which knows only the letters A to Z: a whole-word search for "café", "über" or any
 * Armenian or Cyrillic word found nothing, "caf" was a whole word in "café", and with a regular expression only its
 * first and last alternatives were held to a word's edges. A temporary vault.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Vault } from '../../src/main/vault/store'

let root: string
let vault: Vault

const NOTES: Record<string, string> = {
  'Cafe.md': '# Café\n\nA café, then the cafés.\n',
  'Greeting.md': '# Բարև\n\nԲարև, աշխարհ. Բարևներ.\n',
  'Pets.md': '# Pets\n\nA cat, a hotdog and a dog.\n'
}

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-whole-word-'))
  for (const [rel, text] of Object.entries(NOTES)) fs.writeFileSync(path.join(root, rel), text)
  vault = new Vault()
  await vault.open(root)
})

afterEach(async () => {
  await vault.close()
  fs.rmSync(root, { recursive: true, force: true })
})

const read = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8')

/** Each note the search lists, with the matched text of each row. */
async function wholeWord(query: string, regex = false): Promise<Record<string, string[]>> {
  const hits = await vault.search(query, { wholeWord: true, regex })
  return Object.fromEntries(hits.filter((hit) => hit.count > 0).map((hit) => [hit.relPath, hit.matches.map((match) => match.matched)]))
}

describe('a whole-word search (decision 274)', () => {
  it('finds a word with letters past A to Z, and not the longer words it begins', async () => {
    expect(await wholeWord('café')).toEqual({ 'Cafe.md': ['Café', 'café'] })
    expect(await wholeWord('Բարև')).toEqual({ 'Greeting.md': ['Բարև', 'Բարև'] })
  })

  it('does not find a word inside a longer word that goes on in letters past A to Z', async () => {
    expect(await wholeWord('caf')).toEqual({})
  })

  it('holds each alternative of a regular expression to a word’s edges', async () => {
    expect(await wholeWord('cat|dog', true)).toEqual({ 'Pets.md': ['cat', 'dog'] })
  })

  it('replaces the whole word only', async () => {
    await vault.replaceAll('Բարև', 'Ողջույն', { wholeWord: true })
    expect(read('Greeting.md')).toBe('# Ողջույն\n\nՈղջույն, աշխարհ. Բարևներ.\n')
  })
})
