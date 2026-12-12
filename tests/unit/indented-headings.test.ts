/**
 * A `#` heading may be indented by up to three spaces, and the editor draws it as a heading (PROGRESS.md decision
 * 296). Four spaces make it code. Every other reader took a heading to start at the left edge, so ` ## Steps` was
 * heading-sized in the editor and nothing anywhere else: not in the Outline or a contents block, not a section a
 * link could name, and a paragraph in the export.
 */
import { Text } from '@codemirror/state'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { parseNote } from '../../src/main/vault/parse'
import { HEADING, factsOf } from '../../src/renderer/src/editor/line-facts'
import { startsBlock } from '../../src/renderer/src/editor/blocks'
import { repeatedTitle } from '../../src/renderer/src/editor/title-line'
import { stickyLines } from '../../src/renderer/src/lib/md-structure'
import { headingsOf } from '../../src/renderer/src/lib/quick-query'
import { hoverBlocks } from '../../src/shared/hover-markdown'
import { previewOf } from '../../src/shared/link-preview'
import { markdownToHtml } from '../../src/shared/markdown-html'
import { noteExcerpt, withoutTitleHeading } from '../../src/shared/note-excerpt'
import { noteProblems, problemLookup } from '../../src/shared/problems'
import { sliceSection } from '../../src/shared/sections'

const stat = { mtimeMs: 0, birthtimeMs: 0, size: 0 }
const NOTE = ' # Plan\n\nIntro.\n\n  ## Steps\n\nStep one.\n\n   ### Detail\n\nMore.\n\n    # Code\n'
const meta = (content: string) => parseNote('Indented.md', '/v/Indented.md', content, stat).meta
const doc = (text: string): Text => Text.of(text.split('\n'))

describe('a heading indented by up to three spaces (decision 296)', () => {
  it('is in the index: the title, the headings, and the links that name them', () => {
    expect(meta(NOTE).title).toBe('Plan')
    expect(meta(NOTE).headings.map((h) => [h.level, h.text])).toEqual([[1, 'Plan'], [2, 'Steps'], [3, 'Detail']])
    const lookup = problemLookup([meta(NOTE)], [])
    expect(noteProblems('[[Indented#Steps]] [[Indented#Detail]]', lookup, null)).toEqual([])
    expect(noteProblems(`${NOTE}\n[[#Steps]]\n`, lookup, null)).toEqual([])
  })

  it('opens a section a link can name, and a preview of it leaves the heading off', () => {
    expect(sliceSection(NOTE, 'Steps', null)).toBe('  ## Steps\n\nStep one.\n\n   ### Detail\n\nMore.\n\n    # Code')
    expect(previewOf(NOTE, 'Indented', 'Indented#Detail')).toEqual({ title: 'Indented › Detail', body: 'More.\n\n    # Code', missing: false })
  })

  it('is in the Outline, the pinned headings, the export, the excerpt and a hover', () => {
    expect(headingsOf(NOTE)).toEqual([
      { level: 1, text: 'Plan', line: 0 },
      { level: 2, text: 'Steps', line: 4 },
      { level: 3, text: 'Detail', line: 8 }
    ])
    expect(stickyLines(NOTE.split('\n'), 10).map((h) => h.text)).toEqual(['Plan', 'Steps', 'Detail'])
    expect(markdownToHtml('  ## Steps').html).toBe('<h2 id="steps">Steps</h2>')
    expect(noteExcerpt('Intro.\n\n  ## Steps\n\nStep one.\n', 'Indented.md')).toBe('Intro. Steps Step one.')
    expect(hoverBlocks(' ### `add`')).toEqual([{ kind: 'heading', parts: [{ text: 'add', code: true }] }])
  })

  it('is a heading to the editor’s helpers: its line, a block handle, and a first heading that repeats the name', () => {
    expect(factsOf(doc('  ## Steps')).is(1, HEADING)).toBe(true)
    expect(startsBlock(doc('Text.\n  ## Steps\nMore.'), 2)).toBe(true)
    expect(repeatedTitle(doc(' # Indented\n\nBody'), 'Indented.md')).toEqual({ fromLine: 1, toLine: 2 })
    expect(withoutTitleHeading(' # Indented\n\nBody', 'Indented')).toBe('\nBody')
  })

  it('is code at four spaces, as the editor shows it', () => {
    expect(meta('    # Code\n').headings).toEqual([])
    expect(headingsOf('    # Code')).toEqual([])
    expect(markdownToHtml('    # Code').html).not.toContain('<h1')
    expect(factsOf(doc('    # Code')).is(1, HEADING)).toBe(false)
  })
})

describe('an indented heading, for any words and indent (decision 296)', () => {
  const words = fc.stringMatching(/^[a-z][a-z ]{0,10}[a-z]$/)

  it('is the same heading as the one at the left edge up to three spaces, and none at four', () => {
    fc.assert(
      fc.property(words, fc.integer({ min: 1, max: 6 }), fc.integer({ min: 0, max: 4 }), (text, level, indent) => {
        const line = `${' '.repeat(indent)}${'#'.repeat(level)} ${text}`
        const expected = indent < 4 ? [{ level, text, line: 0 }] : []
        expect(headingsOf(line)).toEqual(expected)
        expect(meta(line).headings.map((h) => ({ level: h.level, text: h.text, line: 0 }))).toEqual(expected)
      })
    )
  })
})
