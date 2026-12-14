import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  boardNameProblem,
  boardsIn,
  cleanBoardName,
  cleanNoteName,
  folderNameProblem,
  foldersIn,
  inlineOutcome,
  namesInFolder,
  noteNameProblem,
  renameOutcome,
  takenBesides
} from '../../src/renderer/src/lib/note-name'

describe('cleanNoteName', () => {
  it('trims space and a typed .md, since the extension is added for you', () => {
    expect(cleanNoteName('  Groceries  ')).toBe('Groceries')
    expect(cleanNoteName('Groceries.MD')).toBe('Groceries')
    expect(cleanNoteName('Groceries .md ')).toBe('Groceries')
  })

  it('keeps dots and spaces inside a name', () => {
    expect(cleanNoteName('v1.2 release notes')).toBe('v1.2 release notes')
  })
})

describe('noteNameProblem', () => {
  it('accepts an ordinary name', () => {
    expect(noteNameProblem('Meeting notes', [])).toBeNull()
  })

  it('asks for a name when there is none', () => {
    expect(noteNameProblem('   ', [])).toBe('A note needs a name.')
    expect(noteNameProblem('.md', [])).toBe('A note needs a name.')
  })

  it('refuses a slash, which would make a folder', () => {
    expect(noteNameProblem('a/b', [])).toBe('A name can’t contain / or \\.')
    expect(noteNameProblem('a\\b', [])).toBe('A name can’t contain / or \\.')
  })

  it('refuses characters a file name can’t hold on some system, naming the one found', () => {
    expect(noteNameProblem('What? Why', [])).toBe('A name can’t contain ?')
    expect(noteNameProblem('a:b', [])).toBe('A name can’t contain :')
    expect(noteNameProblem('tab\there', [])).toBe('A name can’t contain control characters.')
  })

  it('refuses a leading dot, which would hide the file', () => {
    expect(noteNameProblem('.secret', [])).toBe('A name can’t start with a dot: the file would be hidden.')
  })

  it('refuses a name longer than the file it would become', () => {
    expect(noteNameProblem('x'.repeat(121), [])).toBe('That name is too long; keep it to 120 characters.')
    expect(noteNameProblem('x'.repeat(120), [])).toBeNull()
  })

  it('refuses the characters links give a meaning to, rather than dropping them from the file', () => {
    expect(noteNameProblem('Q#1', [])).toBe('A name can’t contain #: a link uses it to point at a heading.')
    expect(noteNameProblem('a^b', [])).toBe('A name can’t contain ^: a link uses it to point at a block.')
    expect(noteNameProblem('[draft]', [])).toBe('A name can’t contain [ or ]: links are written between [[ and ]].')
    expect(folderNameProblem('Q#1', [])).toBe('A name can’t contain #: a link uses it to point at a heading.')
  })

  it('reads runs of spaces as one, as the file will have them', () => {
    expect(cleanNoteName('  Big   plan  ')).toBe('Big plan')
    expect(noteNameProblem('Big   plan', ['Big plan'])).toBe('There’s already a note called “Big plan” here.')
  })

  it('refuses a name already used in the folder, whatever its case', () => {
    expect(noteNameProblem('groceries', ['Groceries'])).toBe('There’s already a note called “Groceries” here.')
    expect(noteNameProblem('Groceries.md', ['Groceries'])).toBe('There’s already a note called “Groceries” here.')
  })
})

describe('namesInFolder', () => {
  it('lists the names of notes directly in a folder, without the extension', () => {
    const notes = ['Tabs/One.md', 'Tabs/Deep/Two.md', 'Root.md', 'Tabsy/Three.md']
    expect(namesInFolder(notes, 'Tabs')).toEqual(['One'])
    expect(namesInFolder(notes, '')).toEqual(['Root'])
  })
})

describe('folderNameProblem', () => {
  it('accepts an ordinary name, with spaces and dots inside', () => {
    expect(folderNameProblem('Q3 plans v1.2', [])).toBeNull()
  })

  it('takes a name ending in .md as it is, since a folder gets no extension', () => {
    expect(folderNameProblem('notes.md', [])).toBeNull()
  })

  it('refuses an empty name, a slash, a leading dot and characters files can’t hold', () => {
    expect(folderNameProblem('   ', [])).toBe('A folder needs a name.')
    expect(folderNameProblem('a/b', [])).toBe('A name can’t contain / or \\.')
    expect(folderNameProblem('.hidden', [])).toBe('A name can’t start with a dot: the folder would be hidden.')
    expect(folderNameProblem('a:b', [])).toBe('A name can’t contain :')
    expect(folderNameProblem('a\u0007b', [])).toBe('A name can’t contain control characters.')
    expect(folderNameProblem('x'.repeat(121), [])).toBe('That name is too long; keep it to 120 characters.')
  })

  it('refuses a folder already there, whatever its case, naming it as it is', () => {
    expect(folderNameProblem(' garden ', ['Garden'])).toBe('There’s already a folder called “Garden” here.')
  })
})

describe('foldersIn', () => {
  it('lists the folders directly inside a folder, or at the root', () => {
    const all = ['Garden', 'Garden/Bulbs', 'Garden/Bulbs/Tulips', 'Archive', 'Gardening']
    expect(foldersIn(all, 'Garden')).toEqual(['Bulbs'])
    expect(foldersIn(all, '')).toEqual(['Garden', 'Archive', 'Gardening'])
    expect(foldersIn(all, 'Garden/Bulbs/Tulips')).toEqual([])
  })
})

describe('inlineOutcome', () => {
  it('creates on Enter with a good name, and keeps asking while the name has a problem', () => {
    expect(inlineOutcome('Tulips', null, 'enter')).toBe('create')
    expect(inlineOutcome('Roses', 'There’s already a note called “Roses” here.', 'enter')).toBe('stay')
  })

  it('cancels Enter on an empty box, as dismissing would', () => {
    expect(inlineOutcome('  ', 'A note needs a name.', 'enter')).toBe('cancel')
  })

  it('creates when focus leaves a good name, as VS Code does, and otherwise leaves nothing behind', () => {
    expect(inlineOutcome('Tulips', null, 'leave')).toBe('create')
    expect(inlineOutcome('Roses', 'taken', 'leave')).toBe('cancel')
    expect(inlineOutcome('', 'A note needs a name.', 'leave')).toBe('cancel')
  })
})

describe('renameOutcome', () => {
  it('renames to a good new name, on Enter or on leaving the box', () => {
    expect(renameOutcome('Plan B', 'Plan', null, 'enter')).toBe('rename')
    expect(renameOutcome('Plan B', 'Plan', null, 'leave')).toBe('rename')
  })

  it('does nothing when the name is left as it was, spaces aside', () => {
    expect(renameOutcome('Plan', 'Plan', null, 'enter')).toBe('cancel')
    expect(renameOutcome('  Plan ', 'Plan', null, 'leave')).toBe('cancel')
  })

  it('renames a change of case alone', () => {
    expect(renameOutcome('plan', 'Plan', null, 'enter')).toBe('rename')
  })

  it('keeps asking on Enter for a name that can’t be used, and drops it on leaving', () => {
    expect(renameOutcome('a/b', 'Plan', 'A name can’t contain / or \\.', 'enter')).toBe('stay')
    expect(renameOutcome('a/b', 'Plan', 'A name can’t contain / or \\.', 'leave')).toBe('cancel')
  })

  it('gives up on an emptied box', () => {
    expect(renameOutcome('  ', 'Plan', 'A note needs a name.', 'enter')).toBe('cancel')
  })
})

describe('takenBesides', () => {
  it('leaves out the name being changed, so keeping it or changing its case is not a clash', () => {
    expect(takenBesides(['Plan', 'Notes', 'plan b'], 'Plan')).toEqual(['Notes', 'plan b'])
    expect(noteNameProblem('PLAN', takenBesides(['Plan', 'Notes'], 'Plan'))).toBeNull()
    expect(noteNameProblem('notes', takenBesides(['Plan', 'Notes'], 'Plan'))).toBe('There’s already a note called “Notes” here.')
  })
})

describe('note names, for any text typed', () => {
  it('never throw, and an accepted name is clean, non-empty and free of what a file name can’t hold', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary', maxLength: 260 }), fc.array(fc.string()), (raw, taken) => {
        const problem = noteNameProblem(raw, taken)
        if (problem !== null) return
        const name = cleanNoteName(raw)
        expect(name.length).toBeGreaterThan(0)
        expect(name.length).toBeLessThanOrEqual(200)
        expect(name).toBe(name.trim())
        expect(/[\\/<>:"|?*\u0000-\u001f]/.test(name)).toBe(false)
        expect(name.startsWith('.')).toBe(false)
        expect(taken.map((t) => t.toLowerCase())).not.toContain(name.toLowerCase())
      })
    )
  })

  it('refuse a name once a note of that name exists, in any case', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 40 }), fc.boolean(), (raw, upper) => {
        if (noteNameProblem(raw, []) !== null) return
        const name = cleanNoteName(raw)
        const existing = upper ? name.toUpperCase() : name.toLowerCase()
        expect(noteNameProblem(raw, [existing])).toMatch(/already a note/)
      })
    )
  })

  it('judges folder names by the note rules, except that .md is part of a folder’s name', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 30 }), fc.array(fc.string({ maxLength: 8 }), { maxLength: 5 }), (raw, taken) => {
        const problem = folderNameProblem(raw, taken)
        const name = raw.trim()
        if (problem === null) {
          expect(name).not.toBe('')
          expect(name).not.toMatch(/[\\/<>:"|?*\u0000-\u001f\u007f]/)
          expect(name.startsWith('.')).toBe(false)
          expect(taken.some((t) => t.toLowerCase() === name.toLowerCase())).toBe(false)
        }
        if (name !== '' && taken.some((t) => t.toLowerCase() === name.toLowerCase())) expect(problem).not.toBeNull()
      })
    )
  })

  it('creates only a good name, and never stays put once focus has left', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 12 }), fc.option(fc.string(), { nil: null }), fc.constantFrom<'enter' | 'leave'>('enter', 'leave'), (raw, problem, how) => {
        const outcome = inlineOutcome(raw, problem, how)
        if (outcome === 'create') expect(problem).toBeNull()
        if (how === 'leave') expect(outcome).not.toBe('stay')
        if (raw.trim() === '') expect(outcome).toBe('cancel')
      })
    )
  })
})

describe('renameOutcome, for any name typed', () => {
  it('never renames to the same name, and otherwise does what naming a new item does', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 20 }), fc.string({ minLength: 1, maxLength: 20 }), fc.option(fc.constant('bad'), { nil: null }), fc.constantFrom('enter' as const, 'leave' as const), (raw, current, problem, how) => {
        const outcome = renameOutcome(raw, current, problem, how)
        if (raw.trim() === current.trim()) expect(outcome).toBe('cancel')
        else expect(outcome).toBe({ create: 'rename', stay: 'stay', cancel: 'cancel' }[inlineOutcome(raw, problem, how)])
      })
    )
  })
})

describe('naming a board (decision 581)', () => {
  it('takes the name as a note’s, without a typed .canvas, which is added for you', () => {
    expect(cleanBoardName('  Road   map.canvas ')).toBe('Road map')
    expect(cleanBoardName('Plan.md')).toBe('Plan.md')
  })

  it('accepts an ordinary name and refuses what no file name may be, calling it a board', () => {
    expect(boardNameProblem('Road map', [])).toBeNull()
    expect(boardNameProblem('  ', [])).toBe('A board needs a name.')
    expect(boardNameProblem('a/b', [])).toBe('A name can’t contain / or \\.')
    expect(boardNameProblem('.hidden', [])).toBe('A name can’t start with a dot: the file would be hidden.')
  })

  it('refuses a board already in the folder, whatever its case, naming it as it is', () => {
    expect(boardNameProblem('main', ['Main'])).toBe('There’s already a board called “Main” here.')
    expect(boardNameProblem('Main.canvas', ['Main'])).toBe('There’s already a board called “Main” here.')
  })

  it('lists the boards directly in a folder, or at the root, by name', () => {
    const boards = ['Top.canvas', 'Boards/Main.canvas', 'Boards/Old/Gone.canvas']
    expect(boardsIn(boards, 'Boards')).toEqual(['Main'])
    expect(boardsIn(boards, '')).toEqual(['Top'])
  })
})
