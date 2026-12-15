/**
 * A board's cards reached from the keyboard (PROGRESS.md decision 618, the fourth audit's settings-keys 1). The board
 * is one Tab stop, and the arrows go from card to card the way they point, as in a grid of files; with Shift they
 * move the card instead, a step of the grid (Alt and the arrows are Back and Forward off the Mac).
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { arrowWay, cardLabel, cardTowards, nudge, tabStop, viewShowing } from '../../src/renderer/src/lib/canvas-keys'

const card = (id: string, x: number, y: number, width = 100, height = 50) => ({ id, x, y, width, height })
type Card = ReturnType<typeof card>
const middle = (c: Card) => ({ x: c.x + c.width / 2, y: c.y + c.height / 2 })

describe('the card an arrow goes to (decision 618)', () => {
  const board = [card('a', 0, 0), card('b', 200, 0), card('c', 200, 200), card('d', 0, 200), card('far', 1000, 10)]

  it('goes to the nearest card whose middle lies that way', () => {
    expect(cardTowards(board, 'a', 'right')).toBe('b')
    expect(cardTowards(board, 'a', 'down')).toBe('d')
    expect(cardTowards(board, 'c', 'left')).toBe('d')
    expect(cardTowards(board, 'c', 'up')).toBe('b')
  })

  it('takes a card in line before a nearer one off to the side', () => {
    const cards = [card('from', 0, 0), card('aside', 150, 140), card('inline', 260, 0)]
    expect(cardTowards(cards, 'from', 'right')).toBe('inline')
  })

  it('goes nowhere when no card lies that way, or the card is not on the board', () => {
    expect(cardTowards(board, 'a', 'left')).toBeNull()
    expect(cardTowards(board, 'a', 'up')).toBeNull()
    expect(cardTowards(board, 'gone', 'right')).toBeNull()
  })
})

describe('the card the board’s Tab stop is on (decision 618)', () => {
  const board = [card('low', 0, 300), card('right', 300, 0), card('left', 0, 0)]

  it('is the card chosen, while it is on the board', () => {
    expect(tabStop(board, ['right'])).toBe('right')
    expect(tabStop(board, ['gone', 'low'])).toBe('low')
  })

  it('is otherwise the top card, the leftmost of those in a row', () => {
    expect(tabStop(board, [])).toBe('left')
    expect(tabStop(board, ['gone'])).toBe('left')
  })

  it('is none on an empty board', () => {
    expect(tabStop([], [])).toBeNull()
  })
})

describe('the arrow keys (decision 618)', () => {
  it('name the way they point', () => {
    expect(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].map(arrowWay)).toEqual(['left', 'right', 'up', 'down'])
    expect(arrowWay('Enter')).toBeNull()
  })

  it('move a card a step that way', () => {
    expect(nudge('left', 10)).toEqual({ x: -10, y: 0 })
    expect(nudge('right', 10)).toEqual({ x: 10, y: 0 })
    expect(nudge('up', 1)).toEqual({ x: 0, y: -1 })
    expect(nudge('down', 1)).toEqual({ x: 0, y: 1 })
  })
})

describe('the view when the keys reach a card (decision 618)', () => {
  const screen = { width: 800, height: 600 }

  it('stays where it is while the card is wholly in it', () => {
    const view = { x: 10, y: 20, zoom: 1 }
    expect(viewShowing(view, screen, card('a', 100, 100))).toBe(view)
  })

  it('puts a card out of it, or partly out, in its middle, at the zoom it has', () => {
    expect(viewShowing({ x: 0, y: 0, zoom: 1 }, screen, card('a', 1000, 0))).toEqual({ x: -650, y: 275, zoom: 1 })
    expect(viewShowing({ x: 0, y: 0, zoom: 2 }, screen, card('a', -20, 0))).toEqual({ x: 340, y: 250, zoom: 2 })
  })
})

describe('what a card is called to a screen reader (decision 618)', () => {
  const at = { id: 'c', x: 0, y: 0, width: 200, height: 80 }

  it('is the first line of a text card, or says it is empty', () => {
    expect(cardLabel({ ...at, type: 'text', text: '\n# Plan\nmore' })).toBe('Text card: # Plan')
    expect(cardLabel({ ...at, type: 'text', text: '  ' })).toBe('Empty text card')
  })

  it('is the file, the address or the group’s name of the others', () => {
    expect(cardLabel({ ...at, type: 'file', file: 'Projects/Plan.md' })).toBe('Card for Projects/Plan.md')
    expect(cardLabel({ ...at, type: 'link', url: 'https://example.org' })).toBe('Card for https://example.org')
    expect(cardLabel({ ...at, type: 'group', label: 'Ideas' })).toBe('Group: Ideas')
    expect(cardLabel({ ...at, type: 'group' })).toBe('Group')
  })
})

describe('the card an arrow goes to, for any board', () => {
  const boards = fc.uniqueArray(
    fc.record({ x: fc.integer({ min: -2000, max: 2000 }), y: fc.integer({ min: -2000, max: 2000 }) }),
    { minLength: 1, maxLength: 12, selector: (p) => `${p.x},${p.y}` }
  )
  const ways = fc.constantFrom('left' as const, 'right' as const, 'up' as const, 'down' as const)

  it('is another card, and its middle lies that way', () => {
    fc.assert(
      fc.property(boards, ways, (points, way) => {
        const cards = points.map((p, i) => card(String(i), p.x, p.y))
        const found = cardTowards(cards, '0', way)
        if (found === null) return
        expect(found).not.toBe('0')
        const from = middle(cards[0])
        const to = middle(cards.find((c) => c.id === found)!)
        const ahead = { left: from.x - to.x, right: to.x - from.x, up: from.y - to.y, down: to.y - from.y }[way]
        expect(ahead).toBeGreaterThan(0)
      })
    )
  })
})
