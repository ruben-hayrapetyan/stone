/**
 * Words over a line of `===` or `---` are no heading in Stone, as its editor shows them (PROGRESS.md decision 294,
 * which undoes 290). CommonMark reads them as a setext heading, but the editor turns that reading off, since a `-`
 * typed under a paragraph made the paragraph flicker to heading size, and shows the words as a paragraph and `---`
 * as a rule. Decision 290 read them as headings everywhere else, on the belief that the editor drew them so: a
 * paragraph followed by a rule then showed in the Outline as a heading, and the export printed it as one.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { parseNote } from '../../src/main/vault/parse'
import { markdownToHtml } from '../../src/shared/markdown-html'
import { withoutTitleHeading } from '../../src/shared/note-excerpt'
import { noteProblems, problemLookup } from '../../src/shared/problems'
import { sliceSection } from '../../src/shared/sections'
import { stickyLines } from '../../src/renderer/src/lib/md-structure'
import { headingsOf } from '../../src/renderer/src/lib/quick-query'

const stat = { mtimeMs: 0, birthtimeMs: 0, size: 0 }
const NOTE = 'Stone\n=====\n\nIntro.\n\nInstall\n-------\n\nSteps.\n'
const meta = (content: string) => parseNote('Readme.md', '/v/Readme.md', content, stat).meta
const html = (markdown: string): string => markdownToHtml(markdown).html

describe('words over === or --- (decision 294)', () => {
  it('are no heading in the index, so the note keeps its file name and a link to them finds nothing', () => {
    expect(meta(NOTE).title).toBe('Readme')
    expect(meta(NOTE).headings).toEqual([])
    const lookup = problemLookup([meta(NOTE)], [])
    expect(noteProblems('[[Readme#Install]]', lookup, null).map((problem) => problem.code)).toEqual(['missing-heading'])
    expect(sliceSection(NOTE, 'Install', null)).toBeNull()
  })

  it('are no heading in the Outline or the pinned headings', () => {
    expect(headingsOf(NOTE)).toEqual([])
    expect(stickyLines(NOTE.split('\n'), 8)).toEqual([])
  })

  it('are a paragraph and a rule in the export, as the editor shows them', () => {
    expect(html('Words\n---\n\nMore.')).toBe(html('Words\n\n---\n\nMore.'))
    expect(html('Stone\n=====\n\nText.')).not.toContain('<h1')
    expect(withoutTitleHeading(NOTE, 'Stone')).toBe(NOTE)
  })
})

describe('a heading, for any lines (decision 294)', () => {
  const line = fc.string({ unit: fc.constantFrom('a', ' ', '=', '-', '>', '`', '|', '%', '1', '.'), maxLength: 8 })

  it('is only ever a line that starts with #', () => {
    fc.assert(
      fc.property(fc.array(line, { maxLength: 12 }), (lines) => {
        expect(headingsOf(lines.join('\n'))).toEqual([])
        expect(meta(lines.join('\n')).headings).toEqual([])
      })
    )
  })
})
