/**
 * A setext heading, words underlined with `===` or `---`, is read as a heading, as CommonMark, GitHub and VS Code
 * read it (PROGRESS.md decision 490, the user's answer; 290 read it so, and 294 took that out because the editor did
 * not draw one). Every reader looked for `#` alone: a README that began "Stone" over "=====" was titled by its file
 * name, the Outline left it out, a link to its "Install" section was reported missing, and the export printed
 * "Stone =====". The editor draws it too, once its underline is finished; that is `tests/ui/setext-headings.test.ts`.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { parseNote } from '../../src/main/vault/parse'
import { markdownToHtml } from '../../src/shared/markdown-html'
import { noteExcerpt, withoutTitleHeading } from '../../src/shared/note-excerpt'
import { noteProblems, problemLookup } from '../../src/shared/problems'
import { sliceSection } from '../../src/shared/sections'
import { setextAsAtx, setextHeadings } from '../../src/shared/setext'
import { stickyLines } from '../../src/renderer/src/lib/md-structure'
import { headingsOf } from '../../src/renderer/src/lib/quick-query'

const stat = { mtimeMs: 0, birthtimeMs: 0, size: 0 }
const NOTE = 'Stone\n=====\n\nIntro.\n\nInstall\n-------\n\nSteps.\n'
const meta = (content: string) => parseNote('Readme.md', '/v/Readme.md', content, stat).meta

describe('a setext heading (decision 490)', () => {
  it('is found with the lines its words take and its underline, and its level', () => {
    expect(setextHeadings(['Stone', '=====', '', 'Two lines', 'of words', '---'])).toEqual([
      { start: 0, underline: 1, level: 1 },
      { start: 3, underline: 5, level: 2 }
    ])
    const belowFrontmatter = setextHeadings(['---', 'title: Readme', '---', 'Body', '==='])
    expect(belowFrontmatter).toEqual([{ start: 3, underline: 4, level: 1 }])
  })

  it('is written as a # heading on its words’ line, the lines under it blank, so every line keeps its number', () => {
    expect(setextAsAtx(['Stone', '=====', '', 'Intro.'])).toEqual(['# Stone #', '', '', 'Intro.'])
    expect(setextAsAtx(['Install', '  ---  '])).toEqual(['## Install ##', ''])
    expect(setextAsAtx(['Two lines', 'of words', '==='])).toEqual(['# Two lines of words #', '', ''])
    expect(setextAsAtx(['Para', '    indented on', '---'])).toEqual(['## Para indented on ##', '', ''])
    expect(setextAsAtx(['## Above', 'Under it', '==='])).toEqual(['## Above', '# Under it #', ''])
  })

  it('keeps a hash its words end in, as words', () => {
    expect(setextAsAtx(['Issue #', '---'])).toEqual(['## Issue # ##', ''])
    expect(meta('Issue #\n---\n').headings.map((h) => h.text)).toEqual(['Issue #'])
  })

  it('is no heading under a list, a quote, a table, code, a comment or nothing, nor in frontmatter', () => {
    const unchanged = [
      ['- item', '---'],
      ['- item', 'lazy words', '---'],
      ['1. item', '==='],
      ['> quoted', '==='],
      ['| a |', '---'],
      ['    code', '---'],
      ['```', 'code', '```', '---'],
      ['%%', 'Parked', '%%', '---'],
      ['Words', '', '---'],
      ['', '==='],
      ['# Heading', '---'],
      ['***', '---'],
      ['---', 'title: Readme', '---', '', 'Body']
    ]
    for (const lines of unchanged) expect(setextAsAtx(lines)).toEqual(lines)
  })

  it('titles the note and is in the index, where a link finds it', () => {
    expect(meta(NOTE).title).toBe('Stone')
    expect(meta(NOTE).headings).toEqual([
      { level: 1, text: 'Stone', line: 0 },
      { level: 2, text: 'Install', line: 5 }
    ])
    expect(meta('---\ntitle: Kept\n---\nBody\n').headings).toEqual([])
    const lookup = problemLookup([meta(NOTE)], [])
    expect(noteProblems('[[Readme#Install]]', lookup, null)).toEqual([])
    expect(noteProblems(`${NOTE}\n[[#Install]]\n`, lookup, null)).toEqual([])
  })

  it('heads a section, from its words down to the next heading', () => {
    expect(sliceSection(NOTE, 'Stone', null)).toBe(NOTE.trimEnd())
    expect(sliceSection(NOTE, 'Install', null)).toBe('Install\n-------\n\nSteps.')
  })

  it('is listed in the Outline and pinned above the lines under it', () => {
    expect(headingsOf(NOTE)).toEqual([
      { level: 1, text: 'Stone', line: 0 },
      { level: 2, text: 'Install', line: 5 }
    ])
    expect(stickyLines(NOTE.split('\n'), 8)).toEqual([
      { line: 0, text: 'Stone', level: 1 },
      { line: 5, text: 'Install', level: 2 }
    ])
    expect(stickyLines(['---', 'title: Kept', '---', 'Body', 'more'], 4)).toEqual([])
  })

  it('is exported as a heading, and left out under the title it gives', () => {
    expect(markdownToHtml('Stone\n=====\n\nText.').html).toBe('<h1 id="stone">Stone</h1>\n<p>Text.</p>')
    expect(markdownToHtml('Words\n---\n\nMore.').html).toBe('<h2 id="words">Words</h2>\n<p>More.</p>')
    expect(withoutTitleHeading(NOTE, 'Stone')).toBe('\nIntro.\n\nInstall\n-------\n\nSteps.\n')
  })

  it('reads as its words in the excerpt, and is left out of it when it names the note', () => {
    expect(noteExcerpt('Intro.\n\nInstall\n---\n\nSteps.\n', 'Readme.md')).toBe('Intro. Install Steps.')
    expect(noteExcerpt('Readme\n======\n\nSteps.\n', 'Readme.md')).toBe('Steps.')
  })
})

describe('a setext heading, for any lines (decision 490)', () => {
  const line = fc.string({ unit: fc.constantFrom('a', ' ', '=', '-', '#', '>', '`', '|', '%', '1', '.'), maxLength: 8 })

  it('keeps every line’s number', () => {
    fc.assert(fc.property(fc.array(line, { maxLength: 12 }), (lines) => setextAsAtx(lines).length === lines.length))
  })

  it('changes nothing where no line is an underline', () => {
    const plain = fc.array(line.filter((text) => !/^ {0,3}(?:=+|-+)[ \t]*$/.test(text)), { maxLength: 12 })
    fc.assert(
      fc.property(plain, (lines) => {
        expect(setextAsAtx(lines)).toEqual(lines)
      })
    )
  })
})
