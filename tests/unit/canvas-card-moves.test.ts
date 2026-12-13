/**
 * A canvas card follows the note it finds, not only the one its path names exactly (PROGRESS.md decision 462). A card
 * finds its note as a link does, in any case and without `.md` (decision 454), but a rename or a move in Stone moved
 * only cards whose path was exact, so a card that showed its note lost it when the note was renamed.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { movedCard } from '../../src/shared/canvas-retarget'

const notes = ['Notes/Plan.md', 'Notes/Idea.md', 'Other.md'].map((relPath) => ({ relPath }))
const renamed = new Map([['Notes/Plan.md', 'Notes/Launch.md']])

describe('where a card goes when files move (decision 462)', () => {
  it('follows its own file, named exactly', () => {
    expect(movedCard('Notes/Plan.md', notes, renamed)).toBe('Notes/Launch.md')
  })

  it('follows the note it finds in another case, or without .md', () => {
    expect(movedCard('notes/plan.md', notes, renamed)).toBe('Notes/Launch.md')
    expect(movedCard('Notes/Plan', notes, renamed)).toBe('Notes/Launch.md')
  })

  it('follows the note it finds into a moved folder', () => {
    const folder = { from: 'Notes', to: 'Work' }
    const moves = new Map([['Notes/Plan.md', 'Work/Plan.md'], ['Notes/Idea.md', 'Work/Idea.md']])
    expect(movedCard('NOTES/idea', notes, moves, folder)).toBe('Work/Idea.md')
  })

  it('stays when the note it finds did not move, or it finds none', () => {
    expect(movedCard('notes/idea.md', notes, renamed)).toBeNull()
    expect(movedCard('Gone.md', notes, renamed)).toBeNull()
    expect(movedCard('Pics/a.png', notes, renamed)).toBeNull()
  })

  it('follows the note its path names exactly over one that differs only by case', () => {
    const both = [{ relPath: 'notes/plan.md' }, ...notes]
    expect(movedCard('Notes/Plan.md', both, renamed)).toBe('Notes/Launch.md')
    expect(movedCard('notes/plan.md', both, renamed)).toBeNull()
  })
})

describe('where a card goes when files move, for any card', () => {
  it('is where the note it finds went, or nowhere when that note stayed', () => {
    const card = fc.constantFrom('Notes/Plan.md', 'notes/plan', 'NOTES/PLAN.MD', 'Notes/Idea', 'Other', 'Gone.md')
    fc.assert(
      fc.property(card, fc.boolean(), (file, movePlan) => {
        const moves = movePlan ? renamed : new Map([['Other.md', 'Kept/Other.md']])
        const finds = file.toLowerCase().replace(/\.md$/, '')
        const target = finds === 'notes/plan' ? 'Notes/Plan.md' : finds === 'other' ? 'Other.md' : null
        expect(movedCard(file, notes, moves)).toBe(target === null ? null : (moves.get(target) ?? null))
      })
    )
  })
})
