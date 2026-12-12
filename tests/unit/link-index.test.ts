/**
 * A link finds its note whichever of Unicode's two forms either is written in (PROGRESS.md decision 282). "é" may be
 * one character or an "e" and a combining accent; a Mac types the first, and the second is how older Mac disks, and
 * some tools that sync or unpack files, write a name. The index compared names as written, so `[[café]]` typed on
 * a Mac did not find a note whose file name held the second form.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { buildLinkIndex, resolveName, type Nameable } from '../../src/shared/link-index'

const COMPOSED = 'caf\u00e9'
const DECOMPOSED = 'cafe\u0301'

const note = (relPath: string, title: string, aliases: string[] = []): Nameable => ({ relPath, title, aliases })

describe('a name in either Unicode form (decision 282)', () => {
  it('finds a note whose file name is decomposed from a link typed composed', () => {
    const index = buildLinkIndex([note(`Recipes/${DECOMPOSED}.md`, DECOMPOSED)])
    expect(resolveName(index, COMPOSED)).toBe(`Recipes/${DECOMPOSED}.md`)
    expect(resolveName(index, `Recipes/${COMPOSED}`)).toBe(`Recipes/${DECOMPOSED}.md`)
  })

  it('finds a note named composed from a link written decomposed, and by an alias either way', () => {
    const index = buildLinkIndex([note(`${COMPOSED}.md`, COMPOSED, [`Le ${DECOMPOSED}`])])
    expect(resolveName(index, DECOMPOSED)).toBe(`${COMPOSED}.md`)
    expect(resolveName(index, `le ${COMPOSED}#Menu`)).toBe(`${COMPOSED}.md`)
  })
})

describe('a name in either Unicode form, for any name', () => {
  it('resolves to the same note', () => {
    const name = fc.string({ unit: 'grapheme', minLength: 1, maxLength: 8 }).filter((text) => text.trim() !== '' && !/[#^/\\|[\]]/.test(text))
    fc.assert(
      fc.property(name, (title) => {
        const index = buildLinkIndex([note(`${title.normalize('NFD')}.md`, title.normalize('NFD'))])
        expect(resolveName(index, title.normalize('NFC'))).toBe(`${title.normalize('NFD')}.md`)
      })
    )
  })
})
