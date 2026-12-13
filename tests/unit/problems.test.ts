import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { buildLinkIndex, resolveName } from '../../src/shared/link-index'
import { compareProblems, countBySeverity, frontmatterFaultLine, mergeNoteProblems, nextProblem, noteProblems, problemCountLabel, problemLookup, serverProblems, type Problem, type ProblemLookup } from '../../src/shared/problems'

const NOTES: Record<string, { headings: string[]; blocks: string[] }> = {
  plan: { headings: ['The **plan**', 'Later ^later', 'Risks'], blocks: ['b1'] },
  'projects/review': { headings: ['Notes'], blocks: [] }
}

const lookup: ProblemLookup = {
  note: (name) => NOTES[name.toLowerCase()] ?? null,
  view: (name) => name.toLowerCase() === 'open tasks',
  isNote: () => false
}

/** The problems as `line:from-to severity code`, which reads at a glance. */
function brief(content: string, frontmatterError: { message: string; line: number } | null = null): string[] {
  return noteProblems(content, lookup, frontmatterError).map((p) => `${p.line}:${p.from}-${p.to} ${p.severity} ${p.code}`)
}

describe('buildLinkIndex and resolveName', () => {
  const index = buildLinkIndex([
    { relPath: 'a/Plan.md', title: 'The plan', aliases: ['roadmap'] },
    { relPath: 'b/Review.md', title: 'Review', aliases: [] },
    { relPath: 'Projects/Review.md', title: 'Project review', aliases: ['Plan'] }
  ])

  it('finds a note by path, file name, title or alias, ignoring case, .md and any fragment', () => {
    expect(resolveName(index, 'a/plan')).toBe('a/Plan.md')
    expect(resolveName(index, 'The Plan')).toBe('a/Plan.md')
    expect(resolveName(index, 'ROADMAP#Risks')).toBe('a/Plan.md')
    expect(resolveName(index, 'Projects/Review.md^b1')).toBe('Projects/Review.md')
    expect(resolveName(index, 'nothing')).toBeNull()
    expect(resolveName(index, '  #Heading')).toBeNull()
  })

  it('lets an alias or title win over a file name, and a full path over everything', () => {
    // "Plan" is a's file name and Projects/Review's alias; aliases and titles are claimed first.
    expect(resolveName(index, 'Plan')).toBe('Projects/Review.md')
    // "Review" is b's title and file name, and Projects/Review's file name.
    expect(resolveName(index, 'Review')).toBe('b/Review.md')
    expect(resolveName(index, 'projects/review')).toBe('Projects/Review.md')
  })

  it('skips a blank name', () => {
    expect(buildLinkIndex([{ relPath: 'x.md', title: '  ', aliases: [''] }]).has('')).toBe(false)
  })
})

describe('buildLinkIndex: a name two notes share (decision 214)', () => {
  const original = { relPath: 'Dup/Weekly.md', title: 'Weekly plan', aliases: ['Plan W'] }
  const copy = { relPath: 'Dup/Weekly copy.md', title: 'Weekly plan', aliases: ['Plan W'] }

  it('goes to the note whose path comes first, so a copy does not take the original’s links', () => {
    for (const notes of [[original, copy], [copy, original]]) {
      const index = buildLinkIndex(notes)
      expect(resolveName(index, 'Plan W')).toBe('Dup/Weekly.md')
      expect(resolveName(index, 'Weekly plan')).toBe('Dup/Weekly.md')
    }
  })

  it('takes a file name in two folders the same way', () => {
    const a = { relPath: 'A/Review.md', title: 'One', aliases: [] }
    const b = { relPath: 'B/Review.md', title: 'Two', aliases: [] }
    expect(resolveName(buildLinkIndex([b, a]), 'Review')).toBe('A/Review.md')
  })

  it('tells apart two files whose names differ only in the case of .md', () => {
    const lower = { relPath: 'x.md', title: 'Lower', aliases: ['same'] }
    const upper = { relPath: 'x.MD', title: 'Upper', aliases: ['same'] }
    expect(resolveName(buildLinkIndex([lower, upper]), 'same')).toBe('x.MD')
    expect(resolveName(buildLinkIndex([upper, lower]), 'same')).toBe('x.MD')
  })
})

describe('buildLinkIndex, for any order of the same notes (decision 214)', () => {
  const name = fc.constantFrom('Plan', 'plan', 'Review', 'Weekly', 'Weekly copy')
  const note = fc.record({
    relPath: fc.tuple(fc.constantFrom('', 'A/', 'b/'), name).map(([folder, file]) => `${folder}${file}.md`),
    title: name,
    aliases: fc.array(name, { maxLength: 2 })
  })
  const twoOrders = fc
    .uniqueArray(note, { selector: (n) => n.relPath, maxLength: 8 })
    .chain((notes) => fc.tuple(fc.constant(notes), fc.shuffledSubarray(notes, { minLength: notes.length })))

  it('gives every name to the same note', () => {
    fc.assert(
      fc.property(twoOrders, ([notes, shuffled]) => {
        expect(buildLinkIndex(shuffled)).toEqual(buildLinkIndex(notes))
      })
    )
  })
})

describe('noteProblems: links', () => {
  it('finds nothing wrong with links to notes, headings and blocks that exist', () => {
    expect(brief('See [[Plan]], [[plan#The plan]], [[Plan#Later]], [[Plan^b1]] and [[Plan#^b1]].')).toEqual([])
    expect(brief('[[Projects/Review#Notes|the notes]] and ![[Plan#Risks]]')).toEqual([])
  })

  it('says a link to a note that does not exist yet is information, not a fault', () => {
    expect(brief('Write [[Someday]] up.')).toEqual(['0:6-17 info missing-note'])
    expect(noteProblems('[[Someday|later]]', lookup)[0].message).toBe('No note named "Someday" yet. Following the link creates it.')
  })

  it('finds a missing note whose name ends in a dot and digits (decision 229)', () => {
    expect(brief('See [[Release 9.9]] and [[Meeting 2026.01.15]].')).toEqual(['0:4-19 info missing-note', '0:24-46 info missing-note'])
  })

  it('warns about a heading or block the note does not have, underlining only the fragment', () => {
    expect(brief('[[Plan#Gone]]')).toEqual(['0:6-11 warning missing-heading'])
    expect(brief('x ![[Plan^nope]]')).toEqual(['0:9-14 warning missing-block'])
    expect(brief('[[Plan#^nope|alias]]')).toEqual(['0:6-12 warning missing-block'])
    expect(noteProblems('[[Plan#Gone]]', lookup)[0].message).toBe('"Plan" has no heading "Gone".')
    expect(noteProblems('[[Plan^nope]]', lookup)[0].message).toBe('"Plan" has no block ^nope.')
  })

  it('checks a link to a heading or block in the same note against the note itself', () => {
    expect(brief('# Top\nA para ^here\n[[#Top]] [[#^here]] [[^here]]')).toEqual([])
    expect(brief('# Top\n[[#Bottom]]')).toEqual(['1:2-9 warning missing-heading'])
    expect(noteProblems('# Top\n[[#Bottom]]', lookup)[0].message).toBe('This note has no heading "Bottom".')
  })

  it('reads a link in a table, whose label follows an escaped pipe (decision 262)', () => {
    expect(brief('| [[Plan\\|the plan]] | [[Plan#Risks\\|risks]] | [[Plan#Gone\\|gone]] |')).toEqual(['0:53-58 warning missing-heading'])
  })

  it('reads the note’s own headings and block ids as the index does, asides cut and comments left out (decision 252)', () => {
    expect(brief('## Goals %%v2%%\n[[#Goals]]')).toEqual([])
    expect(brief('%%\n# Parked\nA line ^old\n%%\n[[#Parked]] [[#^old]]')).toEqual([
      '4:2-9 warning missing-heading',
      '4:14-19 warning missing-block'
    ])
  })

  it('matches a subheading by its last part, and a heading by its words without marks', () => {
    expect(brief('[[Plan#Top#Risks]] [[Plan#the plan]]')).toEqual([])
  })

  it('leaves links to files alone, and links in code, comments and frontmatter', () => {
    expect(brief('![[photo.png]] [[report.pdf]]')).toEqual([])
    expect(brief('`[[Gone]]` and ``[[Gone]]``')).toEqual([])
    expect(brief('```\n[[Gone]]\n```\n~~~js\n[[Gone]]\n~~~')).toEqual([])
    expect(brief('%%\n[[Gone]]\n%%\nand %%[[Gone]]%% here')).toEqual([])
    expect(brief('---\nup: "[[Gone]]"\n---\nbody')).toEqual([])
  })

  it('finds every link on a line, and skips an empty one', () => {
    expect(brief('[[A]] [[]] [[B]]')).toEqual(['0:0-5 info missing-note', '0:11-16 info missing-note'])
  })
})

describe('noteProblems: frontmatter', () => {
  it('reports frontmatter that does not parse as an error on the line the parser names', () => {
    const problems = noteProblems('---\ntitle: [oops\n---\n', lookup, { message: 'unexpected end of the stream', line: 1 })
    expect(problems).toEqual([
      { line: 1, from: 0, to: 12, severity: 'error', code: 'frontmatter', message: 'The frontmatter does not parse: unexpected end of the stream' }
    ])
  })

  it('puts a parse error found past the frontmatter on its last line, and one with no frontmatter or line on the first', () => {
    expect(brief('---\na: b\n---', { message: 'bad', line: 9 })).toEqual(['1:0-4 error frontmatter'])
    expect(brief('---\n---', { message: 'bad', line: 1 })).toEqual(['0:0-3 error frontmatter'])
    expect(brief('x', { message: 'bad', line: 5 })).toEqual(['0:0-1 error frontmatter'])
    expect(brief('', { message: 'bad', line: -1 })).toEqual(['0:0-0 error frontmatter'])
  })

  it('gives the line a parse error is shown on, for the Properties panel to name the same one', () => {
    expect(frontmatterFaultLine('---\ntitle: Broken\ntags: [a, b\n---\n\nBody.', { message: 'bad', line: 4 })).toBe(2)
    expect(frontmatterFaultLine('---\ntitle: [oops\n---\n', { message: 'bad', line: 1 })).toBe(1)
    expect(frontmatterFaultLine('x', { message: 'bad', line: 5 })).toBe(0)
  })

  it('warns that an unquoted time is read as a number of minutes', () => {
    expect(brief('---\nstart: 17:00\nend: "18:00"\nlist:\n  - 9:30\n---\n')).toEqual([
      '1:7-12 warning unquoted-time',
      '4:4-8 warning unquoted-time'
    ])
    expect(noteProblems('---\nstart: 17:00\n---', lookup)[0].message).toBe('17:00 is read as the number 1020. Write "17:00" to keep it a time.')
    expect(noteProblems('---\nat: 1:02:03 # note\n---', lookup)[0].message).toBe('1:02:03 is read as the number 3723. Write "1:02:03" to keep it a time.')
  })

  it('leaves alone what YAML reads as text: minutes past 59, and times after other words', () => {
    expect(brief('---\na: 17:60\nb: at 17:00\nc: 17:00 pm\n---')).toEqual([])
  })

  it('reads frontmatter only at the very top, and an unclosed block as none', () => {
    expect(brief('\n---\nstart: 17:00\n---')).toEqual([])
    expect(brief('---\nstart: 17:00')).toEqual([])
  })
})

describe('noteProblems: tasks', () => {
  it('warns about a task date or time that is not on the calendar', () => {
    expect(brief('- [ ] pay @2026-02-30')).toEqual(['0:11-21 warning bad-date'])
    expect(brief('- [ ] call ~2026-13-01 and @2026-01-01T25:00')).toEqual(['0:12-22 warning bad-date', '0:39-44 warning bad-date'])
    expect(brief('* [x] done 📅 2026-04-31 ⏳ 2026-06-31 ✅ 2026-00-10')).toEqual([
      '0:14-24 warning bad-date',
      '0:27-37 warning bad-date',
      '0:40-50 warning bad-date'
    ])
    expect(noteProblems('- [ ] pay @2026-02-30', lookup)[0].message).toBe('2026-02-30 is not a date, so the task has no due date.')
    expect(noteProblems('- [ ] pay @2026-02-03 25:00', lookup)[0].message).toBe('25:00 is not a time, so the task has no due date.')
  })

  it('accepts real dates, leap days included, and dates outside tasks', () => {
    expect(brief('- [ ] @2028-02-29 ~2026-12-31 14:30 📅 2026-01-01\nNot a task @2026-02-30')).toEqual([])
  })
})

describe('noteProblems: query blocks', () => {
  it('points at each line of a query block it could not read', () => {
    expect(brief('```query\nfrom: Projects\nas: blob\nwhere ???\nlimit: x\n```')).toEqual([
      '2:0-8 warning query',
      '3:0-9 warning query',
      '4:0-8 warning query'
    ])
    expect(noteProblems('```query\nas: blob\n```', lookup)[0].message).toMatch(/^"blob" is not a shape/)
  })

  it('calls a saved view that does not exist an error, and one that does fine', () => {
    expect(brief('```stone\nview: Nope\n```')).toEqual(['1:0-10 error query'])
    expect(noteProblems('```stone\nview: Nope\n```', lookup)[0].message).toBe('There is no saved view named "Nope".')
    expect(brief('```stone\nview: open tasks\n```')).toEqual([])
  })

  it('puts a warning about the whole block on its opening fence', () => {
    expect(brief('```query\nview: Open tasks\nfrom: x\n```')).toEqual(['0:0-8 warning query'])
  })

  it('checks a query block left open to the end of the note', () => {
    expect(brief('```query\nas: blob')).toEqual(['1:0-8 warning query'])
  })
})

describe('noteProblems: order', () => {
  it('lists problems by line, then column', () => {
    const problems = noteProblems('[[B]] [[A]]\n---\n- [ ] @2026-02-30 [[C#x]]', lookup)
    expect(problems.map((p) => `${p.line}:${p.from}`)).toEqual(['0:0', '0:6', '2:7', '2:18'])
  })

  it('counts by severity', () => {
    const problems = noteProblems('---\nx: [\n---\n[[Gone]] [[Plan#No]]', lookup, { message: 'm', line: 1 })
    expect(countBySeverity(problems)).toEqual({ error: 1, warning: 1, info: 1 })
    expect(countBySeverity([])).toEqual({ error: 0, warning: 0, info: 0 })
  })

  it('says the counts in words, one or many', () => {
    expect(problemCountLabel({ error: 1, warning: 0, info: 2 }, ['error', 'warning'])).toBe('1 error, 0 warnings')
    expect(problemCountLabel({ error: 2, warning: 1, info: 1 }, ['info', 'warning', 'error'])).toBe('1 note, 1 warning, 2 errors')
  })

  it('sorts worst first, then by place', () => {
    const at = (severity: Problem['severity'], line: number, from: number): Problem => ({ line, from, to: from, severity, code: 'query', message: '' })
    const sorted = [at('info', 0, 0), at('warning', 5, 0), at('error', 9, 0), at('warning', 5, -1)].sort(compareProblems)
    expect(sorted.map((p) => `${p.severity}${p.line}:${p.from}`)).toEqual(['error9:0', 'warning5:-1', 'warning5:0', 'info0:0'])
  })
})

const at = (line: number, from: number, severity: Problem['severity'] = 'warning'): Problem => ({ line, from, to: from + 1, severity, code: 'query', message: `${line}:${from}` })

describe('nextProblem', () => {
  const list = [at(0, 4), at(2, 0), at(2, 6), at(5, 1)]

  it('goes to the first problem after the caret, and wraps to the first', () => {
    expect(nextProblem(list, { line: 0, column: 0 }, 1)).toBe(list[0])
    expect(nextProblem(list, { line: 0, column: 4 }, 1)).toBe(list[1])
    expect(nextProblem(list, { line: 2, column: 3 }, 1)).toBe(list[2])
    expect(nextProblem(list, { line: 5, column: 1 }, 1)).toBe(list[0])
  })

  it('goes back to the last problem before the caret, and wraps to the last', () => {
    expect(nextProblem(list, { line: 2, column: 6 }, -1)).toBe(list[1])
    expect(nextProblem(list, { line: 9, column: 0 }, -1)).toBe(list[3])
    expect(nextProblem(list, { line: 0, column: 4 }, -1)).toBe(list[3])
  })

  it('finds nothing in a note with no problems', () => {
    expect(nextProblem([], { line: 0, column: 0 }, 1)).toBeNull()
  })

  it('takes problems in any order', () => {
    expect(nextProblem([list[3], list[0], list[2]], { line: 1, column: 0 }, 1)).toBe(list[2])
  })
})

describe('mergeNoteProblems', () => {
  it('puts what an open editor sees in place of what the index last read, and sorts notes by path', () => {
    const indexed = [
      { relPath: 'b.md', problems: [at(1, 0)] },
      { relPath: 'c.md', problems: [at(2, 0)] }
    ]
    const live = new Map([
      ['c.md', []],
      ['a.md', [at(0, 0)]],
      ['b.md', [at(3, 0), at(0, 0, 'error')]]
    ])
    expect(mergeNoteProblems(indexed, live)).toEqual([
      { relPath: 'a.md', problems: [at(0, 0)] },
      { relPath: 'b.md', problems: [at(0, 0, 'error'), at(3, 0)] }
    ])
  })

  it('adds what the language servers say about a note to its own problems, in order (decision 158)', () => {
    const indexed = [{ relPath: 'b.md', problems: [at(4, 0)] }]
    const server = new Map([
      ['a.md', [at(2, 1, 'error')]],
      ['b.md', [at(1, 0, 'warning')]],
      ['c.md', []]
    ])
    expect(mergeNoteProblems(indexed, new Map(), server)).toEqual([
      { relPath: 'a.md', problems: [at(2, 1, 'error')] },
      { relPath: 'b.md', problems: [at(1, 0, 'warning'), at(4, 0)] }
    ])
  })
})

describe('serverProblems', () => {
  it('reads a language server’s problems as the note’s, one that runs on to a later line marked to its line’s end', () => {
    expect(
      serverProblems([
        { line: 3, from: 4, toLine: 3, to: 18, severity: 'error', message: '"x" is not defined' },
        { line: 5, from: 2, toLine: 7, to: 1, severity: 'info', message: 'unused' }
      ])
    ).toEqual([
      { line: 3, from: 4, to: 18, severity: 'error', code: 'server', message: '"x" is not defined' },
      { line: 5, from: 2, to: Number.MAX_SAFE_INTEGER, severity: 'info', code: 'server', message: 'unused' }
    ])
  })
})

describe('problemLookup', () => {
  const notes = [
    { relPath: 'a/Plan.md', title: 'The plan', aliases: ['roadmap'], headings: [{ text: 'Goals' }], blocks: [{ id: 'b1' }] },
    { relPath: 'Other.md', title: 'Other', aliases: [], headings: [], blocks: [] }
  ]
  const look = problemLookup(notes, ['Weekly', 'v-123'])

  it('answers for a note by any name it has, with its headings and block ids', () => {
    expect(look.note('roadmap')).toEqual({ headings: ['Goals'], blocks: ['b1'] })
    expect(look.note('a/plan')).toEqual({ headings: ['Goals'], blocks: ['b1'] })
    expect(look.note('other')).toEqual({ headings: [], blocks: [] })
    expect(look.note('nothing')).toBeNull()
  })

  it('knows saved views by name or id, in any case', () => {
    expect(look.view('weekly')).toBe(true)
    expect(look.view('V-123')).toBe(true)
    expect(look.view('monthly')).toBe(false)
  })

  it('is what noteProblems checks links against', () => {
    expect(noteProblems('[[The plan#Goals]] [[Other#Nope]]', look).map((p) => p.code)).toEqual(['missing-heading'])
  })
})

describe('noteProblems, for any note', () => {
  const line = fc.oneof(
    fc.string({ maxLength: 30 }),
    fc.constantFrom('```', '```query', '~~~', '%%', '---', '- [ ] @2026-02-30', 'as: blob', '[[Plan#Gone]]', '[[Nope]]', 'start: 17:00', '`[[x]]`', '[[', ']]')
  )

  it('places every problem inside the note, on a real line, with from no later than to', () => {
    fc.assert(
      fc.property(fc.array(line, { maxLength: 20 }), (lines) => {
        const content = lines.join('\n')
        const rows = content.split('\n')
        for (const p of noteProblems(content, lookup)) {
          expect(p.line).toBeGreaterThanOrEqual(0)
          expect(p.line).toBeLessThan(rows.length)
          expect(p.from).toBeGreaterThanOrEqual(0)
          expect(p.from).toBeLessThanOrEqual(p.to)
          expect(p.to).toBeLessThanOrEqual(rows[p.line].length)
          expect(p.message.length).toBeGreaterThan(0)
        }
      })
    )
  })

  it('finds nothing in a note whose every link resolves and that has no dates, frontmatter or queries', () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom('Plan', 'plan#Risks', 'Plan^b1', 'Projects/Review#Notes'), { maxLength: 8 }), fc.string({ maxLength: 20 }), (targets, prose) => {
        const clean = prose.replace(/[[\]`%@~\-#:📅⏳🛫✅]/gu, ' ')
        expect(noteProblems(`${clean} ${targets.map((t) => `[[${t}]]`).join(' ')}`, lookup)).toEqual([])
      })
    )
  })

  it('moves every problem down a line when a line of prose goes on top', () => {
    fc.assert(
      fc.property(fc.array(line, { maxLength: 12 }), fc.stringMatching(/^[a-z ]{0,12}$/), (lines, prose) => {
        // A note starting with --- has frontmatter only while that line stays first.
        fc.pre(lines[0] !== '---')
        const content = lines.join('\n')
        const shifted = noteProblems(content, lookup).map((p) => ({ ...p, line: p.line + 1 }))
        expect(noteProblems(`${prose}\n${content}`, lookup)).toEqual(shifted)
      })
    )
  })
})
