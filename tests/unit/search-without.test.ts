/**
 * A search takes `-word` as "without": notes holding the word are left out (PROGRESS.md decision 495). Stone searched
 * `-word` as one more word, so `café -résumé` ranked a note holding both first, as Obsidian does not. `"-word"` in
 * quotes is still searched as text, and a regular expression is searched as typed. A temporary vault.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import fc from 'fast-check'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { extractOperators, holdsNoneOf } from '../../src/main/vault/search-pattern'
import { Vault } from '../../src/main/vault/store'

describe('a query’s -word (decision 495)', () => {
  it('is taken out of the text into the words a note must not hold', () => {
    expect(extractOperators('café -résumé')).toMatchObject({ text: 'café', without: ['résumé'] })
    expect(extractOperators('-draft -old plan')).toMatchObject({ text: 'plan', without: ['draft', 'old'] })
    expect(extractOperators('-draft')).toMatchObject({ text: '', without: ['draft'] })
    expect(extractOperators('path:work plan -draft tag:#x')).toEqual({
      text: 'plan',
      filters: [
        { kind: 'path', value: 'work', negated: false },
        { kind: 'tag', value: 'x', negated: false }
      ],
      without: ['draft']
    })
  })

  it('is text in quotes, inside a word, alone, and in a regular expression', () => {
    expect(extractOperators('"-word"')).toMatchObject({ text: '-word', without: [] })
    expect(extractOperators('well-known x')).toMatchObject({ text: 'well-known x', without: [] })
    expect(extractOperators('a - b -- c')).toMatchObject({ text: 'a - b -- c', without: [] })
    expect(extractOperators('^\\s* -\\d', true)).toMatchObject({ text: '^\\s* -\\d', without: [] })
  })

  it('leaves out a text holding the word, by the search’s case and whole-word options', () => {
    const scope = extractOperators('-Draft')
    expect(holdsNoneOf('a DRAFT here', scope, {})).toBe(false)
    expect(holdsNoneOf('a DRAFT here', scope, { caseSensitive: true })).toBe(true)
    expect(holdsNoneOf('drafted', scope, {})).toBe(false)
    expect(holdsNoneOf('drafted', scope, { wholeWord: true })).toBe(true)
    expect(holdsNoneOf('anything', extractOperators('plain'), {})).toBe(true)
  })
})

describe('a query’s -word, for any words (decision 495)', () => {
  it('is never searched, and a text holding it is always left out', () => {
    const word = fc.stringMatching(/^[a-z]{1,8}$/)
    fc.assert(
      fc.property(word, word, (kept, left) => {
        const scope = extractOperators(`${kept} -${left}`)
        expect(scope).toMatchObject({ text: kept, without: [left] })
        expect(holdsNoneOf(`x ${left} y`, scope, {})).toBe(false)
      })
    )
  })
})

describe('a vault search with -word (decision 495)', () => {
  let root: string
  let vault: Vault

  beforeEach(async () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-search-without-'))
    fs.writeFileSync(path.join(root, 'Both.md'), '# Both\n\nA café and a résumé.\n')
    fs.writeFileSync(path.join(root, 'Cafe.md'), '# Cafe\n\nThe café on the corner.\n')
    fs.writeFileSync(path.join(root, 'Resume.md'), '# Resume\n\nMy résumé, at last.\n')
    vault = new Vault()
    await vault.open(root)
  })

  afterEach(async () => {
    await vault.close()
    fs.rmSync(root, { recursive: true, force: true })
  })

  const found = async (query: string, regex = false): Promise<string[]> =>
    (await vault.search(query, { regex })).map((hit) => hit.relPath).sort()

  it('lists the notes without the word', async () => {
    expect(await found('café -résumé')).toEqual(['Cafe.md'])
    expect(await found('-résumé')).toEqual(['Cafe.md'])
    // A regular expression is searched as typed: no note holds "-résumé".
    expect(await found('-résumé', true)).toEqual([])
  })

  it('replaces only in the notes without the word', async () => {
    expect(await vault.replacePlan('café -résumé', 'tea')).toEqual({ notes: 1, replacements: 1 })
    await vault.replaceAll('café -résumé', 'tea')
    expect(fs.readFileSync(path.join(root, 'Both.md'), 'utf8')).toContain('A café and')
    expect(fs.readFileSync(path.join(root, 'Cafe.md'), 'utf8')).toContain('The tea on')
  })
})
