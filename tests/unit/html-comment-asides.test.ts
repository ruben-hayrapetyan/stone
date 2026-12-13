/**
 * An HTML comment is an aside, as a `%%` one is: the links, tags, tasks and headings inside `<!-- -->` do not count
 * (PROGRESS.md decision 486). The index, Problems, the Links panel, unlinked mentions, Go to heading, section embeds
 * and tag renaming read them as they read any line, so `<!-- [[Plan]] -->` was a backlink no reader of the note
 * saw, and `- [ ]` parked in a comment added to the note's tasks.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { parseNote } from '../../src/main/vault/parse'
import { headingsOf } from '../../src/renderer/src/lib/quick-query'
import { linkLines } from '../../src/shared/link-lines'
import { mentionLines } from '../../src/shared/mention-link'
import { renameTagIn } from '../../src/shared/note-tags'
import { noteProblems, type ProblemLookup } from '../../src/shared/problems'
import { sliceSection } from '../../src/shared/sections'
import { blankHtmlComments, withoutHtmlComments } from '../../src/shared/visible-text'

const NOTE = [
  '# Plan',
  'See [[Kept]] #kept and [kept](Kept%20Too.md).',
  '- [ ] counted <!-- [[Parked]] #parked 📅 2026-01-01 -->',
  '<!-- [[Hidden]] #hidden - [ ] not a task -->',
  '<!--',
  '- [ ] parked task',
  '## Parked heading ^parked',
  '![[Parked.png]]',
  '-->',
  'After it, [[Kept Again]]; `<!--` in code opens nothing: [[Still Kept]].'
].join('\n')

const stat = { mtimeMs: 0, birthtimeMs: 0, size: 0 }

describe('blankHtmlComments (decision 486)', () => {
  it('blanks each comment to spaces, so every line keeps its length and what is found its columns', () => {
    const blank = (n: number): string => ' '.repeat(n)
    expect(blankHtmlComments(['a <!-- b --> c <!-- d', 'e', 'f --> g', '<!-- h -->'])).toEqual([
      `a ${blank(10)} c ${blank(6)}`,
      blank(1),
      `${blank(5)} g`,
      blank(10)
    ])
  })

  it('leaves a comment in code as code: a code block, a code span and a `%%` block', () => {
    const lines = ['```', '<!-- [[A]] -->', '```', '`<!--` [[B]] `-->`', '%%', '<!-- c', '%%', 'd -->']
    expect(blankHtmlComments(lines)).toEqual(lines)
  })
})

describe('the index (decision 486)', () => {
  const { meta, tasks } = parseNote('Plan.md', '/v/Plan.md', NOTE, stat)

  it('counts no link, embed or tag inside a comment', () => {
    expect(meta.links).toEqual(['Kept', 'Kept Too', 'Kept Again', 'Still Kept'])
    expect(meta.embeds).toEqual([])
    expect(meta.tags).toEqual(['kept'])
  })

  it('counts no task, heading or block inside a comment, and reads a task with one as written', () => {
    expect(meta.headings.map((heading) => heading.text)).toEqual(['Plan'])
    expect(meta.blocks).toEqual([])
    expect(tasks.map((task) => [task.text, task.due, task.tags])).toEqual([['counted', null, []]])
    // Ticking a task finds its line by this (decision 466).
    expect(tasks[0].raw).toBe('- [ ] counted <!-- [[Parked]] #parked 📅 2026-01-01 -->')
  })
})

describe('Problems (decision 486)', () => {
  const lookup: ProblemLookup = { note: () => null, view: () => false, isNote: () => false }

  it('marks no link inside a comment, and no heading in one answers', () => {
    const note = '<!-- [[Gone]] -->\n<!--\n## Goals\n-->\n[[Missing]] and [[#Goals]]'
    const found = noteProblems(note, lookup).map((problem) => [problem.line, problem.from, problem.code])
    expect(found).toEqual([
      [4, 0, 'missing-note'],
      [4, 18, 'missing-heading']
    ])
  })
})

describe('the other readers (decision 486)', () => {
  it('lists no line whose only link to the note is in a comment, in the Links panel', () => {
    expect(linkLines('a <!-- [[Plan]] -->\n[[Plan]] here', (name) => name === 'Plan').map((l) => l.line)).toEqual([1])
  })

  it('finds no unlinked mention inside a comment', () => {
    expect(mentionLines('<!-- about Plan -->\n<!--\nPlan\n-->\nPlan again', ['Plan'])).toEqual([4])
  })

  it('offers no heading inside a comment to Go to heading, nor to an embed of a section', () => {
    const note = '<!--\n# Goals\nold\n-->\n# Goals\nnew'
    expect(headingsOf(note).map((heading) => heading.line)).toEqual([4])
    expect(sliceSection(note, 'Goals', null)).toBe('# Goals\nnew')
  })

  it('renames a tag outside comments only, as the index counts it', () => {
    expect(renameTagIn('#idea <!-- #idea -->\n<!--\n#idea\n-->', 'idea', 'thought')).toBe(
      '#thought <!-- #idea -->\n<!--\n#idea\n-->'
    )
  })
})

describe('blankHtmlComments, for any lines (decision 486)', () => {
  const piece = fc.constantFrom('<!--', '-->', '`', '%%', ' ', 'a', '[[B]]', '#c', '```')
  const line = fc.array(piece, { maxLength: 6 }).map((parts) => parts.join(''))

  it('keeps each line’s length, and the text withoutHtmlComments keeps', () => {
    fc.assert(
      fc.property(fc.array(line, { maxLength: 8 }), (lines) => {
        const blanked = blankHtmlComments(lines)
        expect(blanked.map((text) => text.length)).toEqual(lines.map((text) => text.length))
        const words = (list: string[]): string[] => list.map((text) => text.replace(/\s/g, ''))
        expect(words(blanked)).toEqual(words(withoutHtmlComments(lines)))
      })
    )
  })
})
