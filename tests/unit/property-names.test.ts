/**
 * The Properties panel lists a property whatever letters its name holds: `due date`, `Café`, `v1.2` (PROGRESS.md
 * decision 313). Only names of A to Z, digits, `_` and `-` were listed, so a property Obsidian lets anyone name
 * `due date` never showed, and could be neither seen nor changed there.
 */
import fc from 'fast-check'
import { load } from 'js-yaml'
import { describe, expect, it } from 'vitest'
import { listFrontmatterKeys, readFrontmatterKey, setFrontmatterKey } from '../../src/shared/frontmatter'

describe('a property’s name (decision 313)', () => {
  it('may hold spaces, accents, other alphabets and dots', () => {
    const note = '---\ndue date: 2026-01-01\nCafé: yes\nцвет: red\nv1.2: x\nstatus: a\n---\n# Note\n'
    expect(listFrontmatterKeys(note)).toEqual(['due date', 'Café', 'цвет', 'v1.2', 'status'])
    expect(readFrontmatterKey(note, 'due date')).toBe('2026-01-01')
    expect(setFrontmatterKey(note, 'due date', '2026-02-02')).toContain('\ndue date: 2026-02-02\n')
  })

  it('is not a list item, a comment, a nested key or the colon in a value', () => {
    const note = '---\npeople:\n- ann: lead\n# owner: me\nproject:\n  phase: one\nlink: https://example.com\n---\n'
    expect(listFrontmatterKeys(note)).toEqual(['people', 'project', 'link'])
  })
})

describe('a property’s name, for any words (decision 313)', () => {
  const name = fc.stringMatching(/^[a-zà-ÿ][a-z0-9à-ÿ .]{0,10}[a-z0-9à-ÿ]$/)

  it('is listed as YAML reads it', () => {
    fc.assert(
      fc.property(name, (key) => {
        fc.pre(!/\s#|\.\s|\s\./.test(key))
        const note = `---\n${key}: value\n---\n`
        expect(listFrontmatterKeys(note)).toEqual(Object.keys(load(note.split('---\n')[1]) as object))
      })
    )
  })
})
