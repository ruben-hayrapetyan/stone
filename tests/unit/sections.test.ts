import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  headingIndex,
  headingKey,
  isSectionTarget,
  sectionLabel,
  sliceSection,
  splitTarget,
  targetFrom
} from '../../src/shared/sections'

/** Naming part of a note and cutting it out, for embeds, previews and the exporter (PROGRESS.md decision 230). */

const NOTE = [
  '# Plan',
  'Intro.',
  '',
  '## The **plan** ^plan',
  'Step one.',
  '',
  '### Detail',
  'Fine print.',
  '',
  '```',
  '# not a heading',
  '~~~',
  '## nor this',
  '```',
  '',
  '## Risks',
  'Weather.',
  '',
  ''
].join('\n')

describe('splitting a link target', () => {
  it('splits a note, its heading path and its block', () => {
    expect(splitTarget('Note')).toEqual({ name: 'Note', heading: null, block: null })
    expect(splitTarget(' Note # A#B ')).toEqual({ name: 'Note', heading: 'A#B', block: null })
    expect(splitTarget('Note#H^b-1')).toEqual({ name: 'Note', heading: 'H', block: 'b-1' })
    expect(splitTarget('#^b1')).toEqual({ name: '', heading: null, block: 'b1' })
    expect(splitTarget('Note#')).toEqual({ name: 'Note', heading: null, block: null })
  })

  it('knows a target that names part of a note', () => {
    expect(['Note', 'Note#H', 'Note^b', 'Note#'].map(isSectionTarget)).toEqual([false, true, true, false])
  })
})

describe('cutting out a heading’s section', () => {
  it('gives the whole note when no part is named', () => {
    expect(sliceSection(NOTE, null, null)).toBe(NOTE)
  })

  it('takes the heading down to the next at its level or above, subheadings and code included, blank end dropped', () => {
    expect(sliceSection(NOTE, 'The plan', null)).toBe(
      ['## The **plan** ^plan', 'Step one.', '', '### Detail', 'Fine print.', '', '```', '# not a heading', '~~~', '## nor this', '```'].join('\n')
    )
    expect(sliceSection(NOTE, 'risks', null)).toBe('## Risks\nWeather.')
  })

  it('follows a path of headings, each inside the one before', () => {
    expect(sliceSection(NOTE, 'Plan#The plan#Detail', null)).toBe('### Detail\nFine print.\n\n```\n# not a heading\n~~~\n## nor this\n```')
    expect(sliceSection(NOTE, 'Detail#Risks', null)).toBeNull()
  })

  it('finds nothing for a heading that is not there, one inside code, or an empty path', () => {
    expect([sliceSection(NOTE, 'Missing', null), sliceSection(NOTE, 'not a heading', null), sliceSection(NOTE, '#', null)]).toEqual([null, null, null])
  })

  it('reads lines ended either way', () => {
    expect(sliceSection('# A\r\nx\r\n# B\r\ny', 'A', null)).toBe('# A\nx')
  })
})

describe('the headings a section is found by (decision 251)', () => {
  it('are read as the index reads them, asides cut', () => {
    expect(sliceSection('# Plan %%draft%%\nbody\n# Next', 'Plan', null)).toBe('# Plan %%draft%%\nbody')
  })

  it('leave out a heading in a comment or the frontmatter, which neither names a section nor ends one', () => {
    expect(sliceSection('# A\ntext\n%%\n# Parked\n%%\nmore\n# B', 'A', null)).toBe('# A\ntext\n%%\n# Parked\n%%\nmore')
    expect(sliceSection('%%\n# Parked\n%%', 'Parked', null)).toBeNull()
    expect(sliceSection('---\n# yaml\n---\n# yaml\nx', 'yaml', null)).toBe('# yaml\nx')
  })
})

describe('the heading a link names (decision 253)', () => {
  it('is found written with its marks or without them, as Problems and following the link find it', () => {
    const note = '## **Bold** part\nbody\n## Next'
    expect(sliceSection(note, 'Bold part', null)).toBe('## **Bold** part\nbody')
    expect(sliceSection(note, '**Bold** part', null)).toBe('## **Bold** part\nbody')
  })
})

describe('a heading holding a sign a link cannot, linked as Obsidian writes it (decision 482)', () => {
  it('is found with its # dropped, which a link reads as a heading inside a heading', () => {
    expect(sliceSection('## C# notes\nbody\n## Next', 'C notes', null)).toBe('## C# notes\nbody')
  })

  it('is found with its colon dropped, or with it kept', () => {
    const note = '## Step 1: Install\nrun it\n## Use'
    expect(sliceSection(note, 'Step 1 Install', null)).toBe('## Step 1: Install\nrun it')
    expect(sliceSection(note, 'Step 1: Install', null)).toBe('## Step 1: Install\nrun it')
  })

  it('is found with a | or a ^ dropped, as each would end the link or start a block', () => {
    expect(headingIndex(['Intro', 'Cost | benefit', 'x ^ y'], 'Cost benefit')).toBe(1)
    expect(headingIndex(['Intro', 'Cost | benefit', 'x ^ y'], 'x y')).toBe(2)
  })

  it('is still told from a heading of other words', () => {
    expect(headingIndex(['C# notes'], 'Cnotes')).toBe(-1)
  })
})

describe('the target of a link to part of the note it is in (decision 255)', () => {
  it('names that note, so the link is followed and previewed like any other', () => {
    expect(targetFrom('#Far', 'Notes/Own.md')).toBe('Notes/Own#Far')
    expect(targetFrom('^spot', 'Own.md')).toBe('Own^spot')
    expect(targetFrom('#^spot', 'Own.md')).toBe('Own#^spot')
  })

  it('leaves a link that names its note as written', () => {
    expect(targetFrom('Plan#Goals', 'Own.md')).toBe('Plan#Goals')
    expect(targetFrom('Plan', 'Own.md')).toBe('Plan')
  })
})

describe('cutting out a block', () => {
  it('takes the paragraph an id ends, without the id', () => {
    expect(sliceSection('# H\nOne\nTwo ^b1\n\nThree', null, 'b1')).toBe('One\nTwo')
  })

  it('takes the block above an id on its own line, past blank lines', () => {
    expect(sliceSection('Para one\nPara two\n\n^b2\nAfter', null, 'b2')).toBe('Para one\nPara two')
  })

  it('keeps the run of list items an id ends', () => {
    expect(sliceSection('Intro\n\n- a\n- b ^list\n\nEnd', null, 'list')).toBe('- a\n- b')
  })

  it('finds nothing for a missing id, or an id with nothing above it', () => {
    expect([sliceSection('Text ^b1', null, 'b2'), sliceSection('^b1\nText', null, 'b1')]).toEqual([null, null])
  })

  it('reads an id only after a space or alone on its line, as the index does, so "mc^2" stays text (decision 263)', () => {
    expect(sliceSection('E = mc^2\nArea is r^2\n^einstein', null, 'einstein')).toBe('E = mc^2\nArea is r^2')
    expect(sliceSection('Grows as 2^10 ^b1', null, 'b1')).toBe('Grows as 2^10')
    expect(sliceSection('Grows as 2^10', null, '10')).toBeNull()
    // Not cut as a block id, so the 10 stays; the sign itself is dropped, as a link to the heading drops it (482).
    expect(headingKey('Powers of 2^10')).toBe('powers of 2 10')
  })
})

describe('naming a section', () => {
  it('names the note, then the headings or the block', () => {
    expect([sectionLabel('Plan', 'A#B', null), sectionLabel('Plan', null, 'b1'), sectionLabel('Plan', null, null)]).toEqual([
      'Plan › A › B', 'Plan › ^b1', 'Plan'
    ])
  })

  it('names only the part when the link names no note, as an embed of the note it is in does (decision 256)', () => {
    expect([sectionLabel('', 'Far', null), sectionLabel('', null, 'spot')]).toEqual(['Far', '^spot'])
  })
})

describe('heading links, for any heading', () => {
  it('match the heading with any of # : | dropped (decision 482)', () => {
    // A `^` is left to the examples: one ending the heading starts its block id, which the key cuts first.
    const letters = fc.string({ unit: fc.constantFrom('a', 'B', ' ', '#', ':', '|', '1') })
    fc.assert(
      fc.property(letters, (text) => {
        const written = text.replace(/[#:|]/g, ' ')
        expect(headingKey(written)).toBe(headingKey(text))
      })
    )
  })
})

describe('sections, for any outline', () => {
  const section = fc.record({ level: fc.integer({ min: 1, max: 4 }), body: fc.array(fc.stringMatching(/^[a-z][a-z ]{0,10}$/), { maxLength: 3 }) })

  it('cuts each heading’s section to the next heading at its level or above', () => {
    fc.assert(
      fc.property(fc.array(section, { minLength: 1, maxLength: 8 }), (sections) => {
        const lines = sections.flatMap((s, i) => [`${'#'.repeat(s.level)} Heading ${i}`, ...s.body])
        const markdown = lines.join('\n')
        sections.forEach((s, i) => {
          const start = lines.indexOf(`${'#'.repeat(s.level)} Heading ${i}`)
          const next = sections.findIndex((t, j) => j > i && t.level <= s.level)
          const end = next === -1 ? lines.length : lines.indexOf(`${'#'.repeat(sections[next].level)} Heading ${next}`)
          expect(sliceSection(markdown, `Heading ${i}`, null)).toBe(lines.slice(start, end).join('\n'))
        })
      })
    )
  })
})
