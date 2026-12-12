import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { ancestorFolders, folderDefinedBy, folderName, folderNotePath, homeFolder, isFolderNote, parentFolder } from '../../src/shared/folder-note'
import { graphemes, MAX_GLYPH_LENGTH, normalizePageIcon, pageIconKind, pageIconLength } from '../../src/shared/page-icon'
import { MARKER_RE, markerFor } from '../../src/shared/print-markers'
import { alignmentsOf, splitRow, TABLE_ROW_RE, TABLE_RULE_RE } from '../../src/shared/table-model'
import { safeColour, SWATCHES } from '../../src/shared/text-colour'

/** Five small shared modules: tables, page icons, print markers, text colours, folder notes (PROGRESS.md decision 228). */

describe('pipe tables', () => {
  it('knows a table row and an alignment row', () => {
    expect([TABLE_ROW_RE.test('| a | b |'), TABLE_ROW_RE.test('  |a|  '), TABLE_ROW_RE.test('a | b')]).toEqual([true, true, false])
    expect([TABLE_RULE_RE.test('| :--- | ---: |'), TABLE_RULE_RE.test('|---|'), TABLE_RULE_RE.test('| : | : |')]).toEqual([true, true, false])
  })

  it('splits a row on unescaped pipes, with or without the outer pair', () => {
    expect(splitRow('| a | b |')).toEqual(['a', 'b'])
    expect(splitRow('a | b')).toEqual(['a', 'b'])
    expect(splitRow('| a \\| b | c \\x |')).toEqual(['a | b', 'c \\x'])
    expect(splitRow('| |')).toEqual([''])
  })

  it('reads each column’s alignment from the rule row', () => {
    expect(alignmentsOf('| :--- | ---: | :---: | --- |')).toEqual(['left', 'right', 'center', 'left'])
  })
})

describe('page icons', () => {
  it('tells an emoji from a typed glyph', () => {
    expect(['🔥', '❄️', '❄', '1️⃣', '🇦🇲'].map(pageIconKind)).toEqual(Array(5).fill('emoji'))
    expect(['A', '§', '1', '→'].map(pageIconKind)).toEqual(Array(4).fill('glyph'))
  })

  it('counts what a reader would call characters', () => {
    expect([pageIconLength('AB'), pageIconLength('👨‍👩‍👧'), pageIconLength('🇦🇲'), graphemes('é').length]).toEqual([2, 1, 1, 1])
  })

  it('keeps one emoji, or up to three glyphs, and no spaces', () => {
    expect([normalizePageIcon(''), normalizePageIcon('  ')]).toEqual([null, null])
    expect([normalizePageIcon(' 🔥 '), normalizePageIcon('🔥A'), normalizePageIcon('👨‍👩‍👧x')]).toEqual(['🔥', '🔥', '👨‍👩‍👧'])
    expect([normalizePageIcon('A B C D'), normalizePageIcon('A🔥B')]).toEqual(['ABC', 'AB'])
    expect(MAX_GLYPH_LENGTH).toBe(3)
  })
})

describe('print markers', () => {
  it('writes a heading’s marker and reads it back, beside the heading’s own digits too', () => {
    expect([markerFor(0), markerFor(12)]).toEqual(['SPMK000', 'SPMK012'])
    expect([...'SPMK0012026 plans and SPMK002Intro'.matchAll(MARKER_RE)].map((m) => Number(m[1]))).toEqual([1, 2])
  })
})

describe('text colours', () => {
  it('offers swatches whose colours are all safe to write back', () => {
    for (const swatch of SWATCHES) expect([safeColour(swatch.ink), safeColour(swatch.wash)]).toEqual([swatch.ink, swatch.wash])
  })

  it('takes a hex colour of 3, 4, 6 or 8 digits, and nothing else', () => {
    expect(['#ABC', ' #abcd; ', '#a1b2c3', '#a1b2c3d4'].map(safeColour)).toEqual(['#abc', '#abcd', '#a1b2c3', '#a1b2c3d4'])
    expect(['red', '#abcde', '#abc;color:red', 'url(x)', ''].map(safeColour)).toEqual(Array(5).fill(null))
  })
})

describe('folder notes', () => {
  it('names the note that defines a folder', () => {
    expect([folderNotePath('Projects/Q3'), folderNotePath('Projects/'), folderNotePath('')]).toEqual(['Projects/Q3/Q3.md', 'Projects/Projects.md', null])
  })

  it('knows a folder note by its name matching its folder’s', () => {
    expect([folderDefinedBy('Projects/Q3/Q3.md'), folderDefinedBy('Q3/Q3.MD'), folderDefinedBy('Q3/Plan.md'), folderDefinedBy('Q3.md')]).toEqual([
      'Projects/Q3', 'Q3', null, null
    ])
    expect([isFolderNote('Q3/Q3.md'), isFolderNote('Q3/Plan.md')]).toEqual([true, false])
  })

  it('gives a note’s folder, the folder it answers to and the trail above it', () => {
    expect([parentFolder('a/b/c.md'), parentFolder('c.md')]).toEqual(['a/b', ''])
    expect([homeFolder('Projects/Q3/Plan.md'), homeFolder('Projects/Q3/Q3.md'), homeFolder('Q3/Q3.md')]).toEqual(['Projects/Q3', 'Projects', ''])
    expect([ancestorFolders('a/b/c.md'), ancestorFolders('a/b/b.md'), ancestorFolders('c.md')]).toEqual([['a', 'a/b'], ['a'], []])
    expect([folderName('Projects/Q3'), folderName('Projects')]).toEqual(['Q3', 'Projects'])
  })
})

describe('small modules, for any input', () => {
  it('splits a row of cells back into the same cells', () => {
    const cell = fc.stringMatching(/^[a-z |]{0,6}$/).map((text) => text.trim())
    fc.assert(
      fc.property(fc.array(cell, { minLength: 1, maxLength: 5 }), (cells) => {
        expect(splitRow(`| ${cells.map((c) => c.replace(/\|/g, '\\|')).join(' | ')} |`)).toEqual(cells)
      })
    )
  })

  it('keeps a folder note’s path and its folder in step', () => {
    const folder = fc.array(fc.stringMatching(/^[A-Za-z0-9 ]{1,6}$/), { minLength: 1, maxLength: 4 }).map((parts) => parts.join('/'))
    fc.assert(
      fc.property(folder, (rel) => {
        expect(folderDefinedBy(folderNotePath(rel)!)).toBe(rel)
      })
    )
  })

  it('normalises any icon to itself', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 8 }), (typed) => {
        const icon = normalizePageIcon(typed)
        if (icon !== null) expect(normalizePageIcon(icon)).toBe(icon)
      })
    )
  })
})
