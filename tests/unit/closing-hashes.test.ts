/**
 * A heading may end in hashes, `## Steps ###`, which CommonMark reads as marks closing the line, not as words
 * (PROGRESS.md decision 289). The editor hides them as it hides the opening ones, but every other reader kept them:
 * the note was titled "Plan ##", the Outline listed "Steps ###", a link to the heading was reported missing and
 * opened the note at its top, and the exported page headed the section "Steps ###".
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { parseNote } from '../../src/main/vault/parse'
import { hoverBlocks } from '../../src/shared/hover-markdown'
import { markdownToHtml } from '../../src/shared/markdown-html'
import { noteExcerpt } from '../../src/shared/note-excerpt'
import { noteProblems, problemLookup } from '../../src/shared/problems'
import { headingText, sliceSection } from '../../src/shared/sections'
import { stickyLines } from '../../src/renderer/src/lib/md-structure'
import { headingsOf } from '../../src/renderer/src/lib/quick-query'

const stat = { mtimeMs: 0, birthtimeMs: 0, size: 0 }
const NOTE = '# Plan ##\n\nIntro.\n\n## Steps ###   \n\nStep one.\n\n## C# notes\n\nSharp.\n'
const meta = (content: string) => parseNote('Closed.md', '/v/Closed.md', content, stat).meta

describe('a heading’s closing hashes (decision 289)', () => {
  it('are no part of its words', () => {
    expect(headingText('Steps ###')).toBe('Steps')
    expect(headingText('Steps ##   ')).toBe('Steps')
    expect(headingText('Steps\t#')).toBe('Steps')
    expect(headingText('###')).toBe('')
  })

  it('are only hashes that end the line after a space, so a hash among the words stays', () => {
    expect(headingText('C# notes')).toBe('C# notes')
    expect(headingText('Issue #12')).toBe('Issue #12')
    expect(headingText('Tags #work')).toBe('Tags #work')
    expect(headingText('Sharp#')).toBe('Sharp#')
    expect(headingText('Kept \\#')).toBe('Kept \\#')
  })

  it('leave the index the words: the title, the headings, and the links that name them', () => {
    expect(meta(NOTE).title).toBe('Plan')
    expect(meta(NOTE).headings.map((h) => h.text)).toEqual(['Plan', 'Steps', 'C# notes'])
    const lookup = problemLookup([meta(NOTE)], [])
    expect(noteProblems('[[Closed#Steps]] [[Closed#Plan]]', lookup, null)).toEqual([])
    expect(noteProblems(`${NOTE}\n[[#Steps]]\n`, lookup, null)).toEqual([])
  })

  it('leave a heading of nothing but hashes out of the index and the Outline', () => {
    expect(meta('# #\n## ###\nText\n').headings).toEqual([])
    expect(meta('# #\nText\n').title).toBe('Closed')
    expect(headingsOf('# #\n## Real ##\n')).toEqual([{ level: 2, text: 'Real', line: 1 }])
  })

  it('leave the section a link names findable by its words', () => {
    expect(sliceSection(NOTE, 'Steps', null)).toBe('## Steps ###   \n\nStep one.')
  })

  it('are left off wherever a note is shown: the Outline, the pinned headings, the export, the excerpt and a hover', () => {
    expect(headingsOf(NOTE).map((h) => h.text)).toEqual(['Plan', 'Steps', 'C# notes'])
    expect(stickyLines(NOTE.split('\n'), 6)).toEqual([
      { line: 0, text: 'Plan', level: 1 },
      { line: 4, text: 'Steps', level: 2 }
    ])
    expect(markdownToHtml('## Steps ###').html).toBe('<h2 id="steps">Steps</h2>')
    expect(noteExcerpt('Intro.\n\n## Steps ##\n\nStep one.\n', 'Closed.md')).toBe('Intro. Steps Step one.')
    expect(hoverBlocks('### `add` ###')).toEqual([{ kind: 'heading', parts: [{ text: 'add', code: true }] }])
  })
})

describe('a heading’s closing hashes, for any words (decision 289)', () => {
  const words = fc
    .string({ unit: fc.constantFrom('a', 'b', ' ', '\t', '#', '\\', 'é'), maxLength: 12 })
    .map((text) => text.trim())
    .filter((text) => !text.endsWith('#'))
  const closing = fc.tuple(fc.constantFrom(' ', '\t', '  '), fc.integer({ min: 1, max: 8 }), fc.constantFrom('', ' ', '\t '))

  it('come off and leave the words as written', () => {
    fc.assert(
      fc.property(words, closing, (text, [before, count, after]) => {
        expect(headingText(`${text}${before}${'#'.repeat(count)}${after}`)).toBe(text)
      })
    )
  })
})
