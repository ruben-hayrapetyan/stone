/**
 * A link to a canvas opens the board (PROGRESS.md decision 485). `[[Plan.canvas]]` only said "is a canvas, not a
 * note: open it from the canvas view" (decision 323), and Go to file did not list boards. The board a link names is
 * found as a note's is: by its path from the vault's root, or by the end of its path, the one nearest the root first.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { boardChoiceLabel, boardFor, isBoardName, noBoardMessage } from '../../src/shared/board-links'

const boards = ['Boards/Plan.canvas', 'Plan.canvas', 'Work/Deep/Plan.canvas', 'Work/Map.canvas']

describe('the board a link names (decision 485)', () => {
  it('is the board at the path written, from the vault’s root, in any case', () => {
    expect(boardFor('Boards/Plan.canvas', boards)).toBe('Boards/Plan.canvas')
    expect(boardFor('/Work/Map.canvas', boards)).toBe('Work/Map.canvas')
    expect(boardFor('boards/plan.CANVAS', boards)).toBe('Boards/Plan.canvas')
  })

  it('is found by its name alone, or the end of its path, the one nearest the root first', () => {
    expect(boardFor('Map.canvas', boards)).toBe('Work/Map.canvas')
    expect(boardFor('Plan.canvas', boards)).toBe('Plan.canvas')
    expect(boardFor('Deep/Plan.canvas', boards)).toBe('Work/Deep/Plan.canvas')
    expect(boardFor('plan.canvas', ['Work/Deep/Plan.canvas', 'Zoo/Plan.canvas', 'Boards/Plan.canvas'])).toBe(
      'Boards/Plan.canvas'
    )
  })

  it('is nothing when no board has that name or path', () => {
    expect(boardFor('Gone.canvas', boards)).toBeNull()
    expect(boardFor('lan.canvas', boards)).toBeNull()
    expect(boardFor('Other/Plan.canvas', boards)).toBeNull()
    expect(boardFor('Plan.canvas', [])).toBeNull()
  })

  it('says when no board has the name', () => {
    expect(noBoardMessage('Boards/Gone.canvas')).toBe('No board named "Gone.canvas".')
  })
})

describe('which link names a board (decision 485)', () => {
  it('is one ending in .canvas, in any case', () => {
    expect(['Plan.canvas', 'Boards/Plan.CANVAS'].map(isBoardName)).toEqual([true, true])
  })

  // These were tested of decision 323's message, which a board's opening replaced.
  it('is not a name a note may have, nor a file a link opens as its card does (decision 371)', () => {
    const notes = ['Plan', 'Plan.md', 'Release 1.2', 'Node.js', 'Dr. Who', 'report.docx', 'canvas', 'Plan.canvas.md']
    const names = [...notes, 'paper.pdf', 'Attachments/pic.PNG', 'song.mp3', 'clip.mov']
    expect(names.map(isBoardName)).toEqual(names.map(() => false))
  })
})

describe('the board a link names, for any boards (decision 485)', () => {
  const segment = fc.stringMatching(/^[A-Za-z0-9 ()-]{1,8}$/).filter((text) => text.trim() === text && text !== '')
  const board = fc.array(segment, { minLength: 1, maxLength: 3 }).map((parts) => `${parts.join('/')}.canvas`)
  const unique = (list: string[]): string[] =>
    list.filter((item, at) => list.findIndex((other) => other.toLowerCase() === item.toLowerCase()) === at)

  it('is the board at the path written, and one with the name written', () => {
    fc.assert(
      fc.property(fc.array(board, { minLength: 1, maxLength: 6 }).map(unique), fc.nat(), (list, pick) => {
        const wanted = list[pick % list.length]
        expect(boardFor(wanted, list)).toBe(wanted)
        const name = wanted.slice(wanted.lastIndexOf('/') + 1)
        const found = boardFor(name, list)!
        expect(found.slice(found.lastIndexOf('/') + 1).toLowerCase()).toBe(name.toLowerCase())
        expect(found.split('/').length).toBeLessThanOrEqual(wanted.split('/').length)
      })
    )
  })
})

describe('a board’s name in the canvas view’s list (decision 583)', () => {
  const listed = ['Work/Plan.canvas', 'Home/Plan.canvas', 'Plan.canvas', 'Work/Deep/Map.canvas']

  it('is the name alone when no other board has it', () => {
    expect(boardChoiceLabel('Work/Deep/Map.canvas', listed)).toBe('Map')
  })

  it('has its folder beside it when another board has the name, as the trash tells two notes apart', () => {
    expect(boardChoiceLabel('Work/Plan.canvas', listed)).toBe('Plan — Work')
    expect(boardChoiceLabel('Home/Plan.canvas', listed)).toBe('Plan — Home')
    expect(boardChoiceLabel('Plan.canvas', listed)).toBe('Plan — Vault root')
  })

  it('names a board not in the list by its name alone', () => {
    expect(boardChoiceLabel('Gone/Plan.canvas', [])).toBe('Plan')
  })
})
