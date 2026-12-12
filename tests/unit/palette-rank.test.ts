import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { commandMatchScore, matchScore, noteMatchScore, rankPalette, type PaletteRow } from '../../src/renderer/src/lib/palette-rank'
import { noteFileName } from '../../src/renderer/src/lib/tree-label'

interface Cmd { id: string; label: string; usesQuery?: boolean }
interface Doc { id: string; name: string }
interface Hit { relPath: string; title: string }

const cmd = (id: string, label: string, usesQuery = false): Cmd => ({ id, label, ...(usesQuery ? { usesQuery } : {}) })

/** The palette's commands as they read while something is typed. */
function commandsFor(query: string): Cmd[] {
  return [
    cmd('new-note', `Create note "${query}"`, true),
    cmd('claude', `Ask Claude to draw "${query}"`, true),
    cmd('open-folder', 'Open folder…'),
    cmd('settings', 'Open settings'),
    cmd('split', 'Split the editor'),
    cmd('view-trash', 'Show trash'),
    cmd('close-split', 'Close split')
  ]
}

// Headings that differ from the file names, as they often do: the palette goes by the file name, as the tree does.
const NOTES: Hit[] = [
  { relPath: 'Welcome.md', title: 'Hello there' },
  { relPath: 'reference/Glossary.md', title: 'Terms we use' },
  { relPath: 'Glossary of splits.md', title: 'How panes divide' }
]

const ids = (rows: PaletteRow<Cmd, Doc, Hit>[]): string[] =>
  rows.map((row) => (row.kind === 'command' ? row.command.id : row.kind === 'doc' ? `doc:${row.doc.id}` : `note:${row.note.relPath}`))

function rank(query: string, extra: Partial<{ documents: Doc[]; hits: Hit[]; notes: Hit[] }> = {}) {
  return rankPalette({ query, commands: commandsFor(query), documents: [], notes: NOTES, hits: [], ...extra })
}

describe('matchScore', () => {
  it('ranks an exact match over a prefix, a word start, a substring, and scattered words', () => {
    expect(matchScore('Split', 'split')).toBe(4)
    expect(matchScore('Split the editor', 'split')).toBe(3)
    expect(matchScore('Close split', 'split')).toBe(2)
    expect(matchScore('Resplit', 'split')).toBe(1)
    expect(matchScore('Split the editor', 'editor split')).toBe(0)
  })

  it('does not match when any word is missing', () => {
    expect(matchScore('Split the editor', 'split tab')).toBeNull()
  })

  it('ignores case and surrounding space', () => {
    expect(matchScore('GLOSSARY', '  glossary ')).toBe(4)
  })
})

describe('noteMatchScore', () => {
  it('scores a note by its file name, without the folder or .md', () => {
    expect(noteMatchScore('reference/Glossary.md', 'glossary')).toBe(4)
    expect(noteMatchScore('reference/Glossary.md', 'gloss')).toBe(3)
    expect(noteMatchScore('reference/Glossary.md', 'reference')).toBeNull()
    expect(noteMatchScore('reference/Glossary.md', 'md')).toBeNull()
  })

  it('scores a daily note by its date as the tree shows it, or as its file is named, whichever fits better', () => {
    expect(noteMatchScore('Journal/2026-11-30.md', '30 nov 2026')).toBe(4)
    expect(noteMatchScore('Journal/2026-11-30.md', '2026-11-30')).toBe(4)
    expect(noteMatchScore('Journal/2026-11-30.md', 'nov')).toBe(2)
    expect(noteMatchScore('Journal/2026-11-30.md', '2026-11')).toBe(3)
  })
})

describe('a name in either Unicode form (decision 283)', () => {
  it('is found by a query typed in the other', () => {
    expect(noteMatchScore('Recipes/cafe\u0301.md', 'caf\u00e9')).toBe(4)
    expect(matchScore('caf\u00e9 menu', 'cafe\u0301')).toBe(3)
  })

  it('is one word to the starts of words, its accent and all', () => {
    expect(commandMatchScore('Re\u0301sume\u0301 notes', 'rn')).toBe(-1)
    expect(commandMatchScore('Re\u0301sume\u0301 notes', 'rsn')).toBeNull()
  })
})

describe('rankPalette, with nothing typed', () => {
  it('lists recent notes, then every command in its order', () => {
    const rows = rankPalette({ query: ' ', commands: commandsFor(''), documents: [{ id: 'd', name: 'Doc' }], notes: NOTES, hits: [] })
    expect(ids(rows)).toEqual([
      'note:Welcome.md', 'note:reference/Glossary.md', 'note:Glossary of splits.md',
      'new-note', 'claude', 'open-folder', 'settings', 'split', 'view-trash', 'close-split'
    ])
    expect(rows.map((r) => r.section)).toEqual([...Array(3).fill('Recent notes'), ...Array(7).fill('Commands')])
  })

  it('puts the commands used most recently first, and does not list them twice', () => {
    const rows = rankPalette({ query: '', commands: commandsFor(''), documents: [], notes: NOTES.slice(0, 1), hits: [], recent: ['split', 'settings', 'gone'] })
    expect(ids(rows)).toEqual([
      'split', 'settings', 'note:Welcome.md',
      'new-note', 'claude', 'open-folder', 'view-trash', 'close-split'
    ])
    expect(rows.map((r) => r.section)).toEqual(['Recently used', 'Recently used', 'Recent notes', ...Array(5).fill('Commands')])
  })

  it('keeps five recently used commands and eight recent notes', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ id: `${i}`, label: `c ${i}`, relPath: `n${i}.md`, title: '' }))
    const rows = rankPalette({ query: '', commands: many, documents: [], notes: many, hits: [], recent: many.map((c) => c.id) })
    expect(rows.filter((r) => r.section === 'Recently used')).toHaveLength(5)
    expect(rows.filter((r) => r.section === 'Recent notes')).toHaveLength(8)
    expect(rows.filter((r) => r.kind === 'command')).toHaveLength(12)
  })
})

describe('commandMatchScore', () => {
  it('scores like matchScore when the words are there', () => {
    expect(commandMatchScore('Toggle sidebar', 'toggle sidebar')).toBe(4)
    expect(commandMatchScore('Toggle sidebar', 'side tog')).toBe(0)
  })

  it('matches the starts of words, in order, below any other kind of match', () => {
    expect(commandMatchScore('Toggle sidebar', 'ts')).toBe(-1)
    expect(commandMatchScore('Toggle sidebar', 'togsid')).toBe(-1)
    expect(commandMatchScore('Go to line', 'gtl')).toBe(-1)
    expect(commandMatchScore('Close this tab', 'ctab')).toBe(-1)
  })

  it('backs off a longer start of a word when a shorter one lets the rest match', () => {
    expect(commandMatchScore('Go gopher', 'gogo')).toBe(-1)
  })

  it('does not match starts of words out of order, or letters from inside a word', () => {
    expect(commandMatchScore('Toggle sidebar', 'st')).toBeNull()
    expect(commandMatchScore('Toggle sidebar', 'ogg')).toBe(1)
    expect(commandMatchScore('Toggle sidebar', 'tgl')).toBeNull()
    expect(commandMatchScore('Go to line', 'gtlx')).toBeNull()
  })
})

describe('rankPalette, with something typed', () => {
  it('finds a command by its id read as words, VS Code’s name for it, below those its label matches (decision 168)', () => {
    const commands = [cmd('word-wrap', 'Stop wrapping long lines'), cmd('wrap-note', 'Word wrap the note')]
    expect(ids(rankPalette({ query: 'word wrap', commands, documents: [], notes: [], hits: [] }))).toEqual(['wrap-note', 'word-wrap'])
    expect(ids(rankPalette({ query: 'toggle word', commands, documents: [], notes: [], hits: [] }))).toEqual([])
  })

  it('puts the command that matches first, not one that only repeats what was typed', () => {
    const rows = rank('split')
    expect(ids(rows)[0]).toBe('split')
    expect(ids(rows).slice(-2)).toEqual(['new-note', 'claude'])
    expect(rows.at(-1)?.section).toBe('Create')
  })

  it('opens a note whose name is exactly what was typed, before anything else', () => {
    const rows = rank('glossary')
    expect(ids(rows)[0]).toBe('note:reference/Glossary.md')
    expect(rows[0].section).toBe('Best match')
  })

  it('goes by the file name, not the heading, as the tree does', () => {
    expect(ids(rank('terms we use'))).toEqual(['new-note', 'claude'])
    expect(ids(rank('glossary'))[0]).toBe('note:reference/Glossary.md')
  })

  it('still lists a note whose text matches, once the full-text search answers', () => {
    const rows = rank('terms', { hits: [{ relPath: 'reference/Glossary.md', title: 'Terms we use' }] })
    expect(ids(rows)).toEqual(['note:reference/Glossary.md', 'new-note', 'claude'])
    expect(rows[0].section).toBe('Matching notes')
  })

  it('opens a daily note typed as the tree shows its date', () => {
    const rows = rank('30 nov 2026', { notes: [...NOTES, { relPath: 'Journal/2026-11-30.md', title: 'A long day' }] })
    expect(ids(rows)[0]).toBe('note:Journal/2026-11-30.md')
    expect(rows[0].section).toBe('Best match')
  })

  it('finds notes by name before the full-text search has answered', () => {
    expect(ids(rank('splits'))).toContain('note:Glossary of splits.md')
  })

  it('orders commands by how well they match, then documents, then notes', () => {
    const rows = rank('split', {
      documents: [{ id: 'a', name: 'split.pdf' }, { id: 'b', name: 'Other.pdf' }],
      hits: [{ relPath: 'Welcome.md', title: 'Hello there' }]
    })
    expect(ids(rows)).toEqual([
      'split', 'close-split', 'doc:a', 'note:Glossary of splits.md', 'note:Welcome.md', 'new-note', 'claude'
    ])
    expect(rows.map((r) => r.section)).toEqual([
      'Commands', 'Commands', 'Documents', 'Matching notes', 'Matching notes', 'Create', 'Create'
    ])
  })

  it('lists a note once when its name and its text both match', () => {
    const rows = rank('glossary', { hits: [{ relPath: 'reference/Glossary.md', title: 'Terms we use' }] })
    expect(ids(rows).filter((id) => id === 'note:reference/Glossary.md')).toHaveLength(1)
  })

  it('offers to create when nothing else matches', () => {
    expect(ids(rank('zebra quokka'))).toEqual(['new-note', 'claude'])
  })

  it('finds a command by the starts of its words', () => {
    expect(ids(rank('shtr'))[0]).toBe('view-trash')
  })

  it('puts the recently used command first among those that match equally well', () => {
    const commands = [cmd('one', 'Open one'), cmd('two', 'Open two'), cmd('three', 'Open three')]
    const rows = rankPalette({ query: 'open', commands, documents: [], notes: [], hits: [], recent: ['three'] })
    expect(ids(rows)).toEqual(['three', 'one', 'two'])
  })

  it('keeps at most twelve commands, five documents and thirty notes', () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ id: `${i}`, name: `x ${i}`, relPath: `x${i}.md`, title: `x ${i}`, label: `x ${i}` }))
    const rows = rankPalette({ query: 'x', commands: many, documents: many, notes: many, hits: [] })
    expect(rows.filter((r) => r.kind === 'command')).toHaveLength(12)
    expect(rows.filter((r) => r.kind === 'doc')).toHaveLength(5)
    expect(rows.filter((r) => r.kind === 'note')).toHaveLength(30)
  })
})

const word = fc.constantFrom('split', 'note', 'glossary', 'open', 'trash', 'the', 'x')
const text = fc.array(word, { minLength: 1, maxLength: 3 }).map((w) => w.join(' '))
const queryArb = fc.oneof(text, word.map((w) => w.toUpperCase()), fc.constant('  '))

describe('rankPalette, for any query, commands, documents and notes', () => {
  const inputs = fc.record({
    query: queryArb,
    commands: fc.array(fc.record({ id: fc.uuid(), label: text, usesQuery: fc.boolean() }), { maxLength: 12 }),
    documents: fc.array(fc.record({ id: fc.uuid(), name: text }), { maxLength: 8 }),
    // Named from the same words as the queries, in a folder or not, with a heading of other words.
    notes: fc.uniqueArray(
      fc.record({
        relPath: fc.tuple(fc.constantFrom('', 'Folder/', 'a/b/'), text).map(([dir, name]) => `${dir}${name}.md`),
        title: fc.string()
      }),
      { maxLength: 12, selector: (n) => n.relPath }
    ),
    hits: fc.uniqueArray(fc.record({ relPath: fc.uuid(), title: text }), { maxLength: 12, selector: (n) => n.relPath })
  })

  it('never puts a command that only repeats the query above a real match', () => {
    fc.assert(
      fc.property(inputs, (input) => {
        if (!input.query.trim()) return
        const rows = rankPalette(input)
        const firstCreate = rows.findIndex((r) => r.kind === 'command' && r.command.usesQuery)
        if (firstCreate < 0) return
        expect(rows.slice(firstCreate).every((r) => r.kind === 'command' && r.command.usesQuery)).toBe(true)
      })
    )
  })

  it('puts a note named exactly as typed first', () => {
    fc.assert(
      fc.property(inputs, (input) => {
        const q = input.query.trim().toLowerCase()
        const rows = rankPalette(input)
        if (!q || !input.notes.some((n) => noteFileName(n.relPath).toLowerCase() === q)) return
        expect(rows[0].kind === 'note' && noteFileName(rows[0].note.relPath).toLowerCase()).toBe(q)
      })
    )
  })

  it('shows only matching commands and documents, each section in one run, and each note once', () => {
    fc.assert(
      fc.property(inputs, (input) => {
        const rows = rankPalette(input)
        const q = input.query.trim()
        for (const row of rows) {
          if (q && row.kind === 'command' && !row.command.usesQuery) expect(commandMatchScore(row.command.label, q)).not.toBeNull()
          if (row.kind === 'doc') expect(matchScore(row.doc.name, q)).not.toBeNull()
        }
        const runs = rows.map((r) => r.section).filter((s, i, all) => i === 0 || all[i - 1] !== s)
        expect(new Set(runs).size).toBe(runs.length)
        const notes = rows.flatMap((r) => (r.kind === 'note' ? [r.note.relPath] : []))
        expect(new Set(notes).size).toBe(notes.length)
      })
    )
  })

  it('ranks the commands it shows from the best match down', () => {
    fc.assert(
      fc.property(inputs, (input) => {
        const q = input.query.trim()
        if (!q) return
        const scores = rankPalette(input).flatMap((r) => (r.kind === 'command' && !r.command.usesQuery ? [matchScore(r.command.label, q)!] : []))
        expect(scores).toEqual([...scores].sort((a, b) => b - a))
      })
    )
  })

  it('lists by name only notes whose file name matches, never because of a heading', () => {
    fc.assert(
      fc.property(inputs, (input) => {
        const q = input.query.trim()
        if (!q) return
        const named = rankPalette({ ...input, hits: [] }).flatMap((r) => (r.kind === 'note' ? [r.note.relPath] : []))
        for (const relPath of named) expect(noteMatchScore(relPath, q)).not.toBeNull()
        const missed = input.notes.filter((n) => noteMatchScore(n.relPath, q) !== null && !named.includes(n.relPath))
        // Only the limit can leave a matching note out.
        if (missed.length > 0) expect(named.length).toBe(30)
      })
    )
  })
})
