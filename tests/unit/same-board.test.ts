/**
 * Whether two boards hold the same cards and arrows, whatever order their keys were written in (PROGRESS.md decision
 * 465). A board changed on disk while a change made in Stone waited to be written is told by it, and Obsidian may
 * write a card's keys in another order without changing the card.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { sameBoard } from '../../src/shared/canvas-text'
import type { CanvasData } from '../../src/shared/types'

const card = { id: 'a', type: 'text', text: 'Mine', x: 0, y: 0, width: 200, height: 80 }
const board = (nodes: object[], edges: object[] = []): CanvasData => ({ nodes, edges }) as CanvasData

describe('two boards (decision 465)', () => {
  it('are the same when their cards hold the same keys in another order', () => {
    const reordered = { height: 80, width: 200, y: 0, x: 0, text: 'Mine', type: 'text', id: 'a' }
    expect(sameBoard(board([card]), board([reordered]))).toBe(true)
  })

  it('are the same when keys inside a card are reordered at any depth', () => {
    const styled = { ...card, styleAttributes: { border: 'dashed', shape: 'pill' } }
    const restyled = { ...card, styleAttributes: { shape: 'pill', border: 'dashed' } }
    expect(sameBoard(board([styled]), board([restyled]))).toBe(true)
  })

  it('differ when a card is added, moved or changed, or an arrow is', () => {
    expect(sameBoard(board([card]), board([card, { ...card, id: 'b' }]))).toBe(false)
    expect(sameBoard(board([card]), board([{ ...card, x: 10 }]))).toBe(false)
    expect(sameBoard(board([card]), board([{ ...card, text: 'Theirs' }]))).toBe(false)
    const arrow = { id: 'e', fromNode: 'a', toNode: 'a' }
    expect(sameBoard(board([card], [arrow]), board([card]))).toBe(false)
  })

  it('differ when their cards come in another order, as the board draws them', () => {
    const other = { ...card, id: 'b' }
    expect(sameBoard(board([card, other]), board([other, card]))).toBe(false)
  })
})

describe('two boards, for any cards', () => {
  const value = fc.oneof(fc.string(), fc.integer(), fc.boolean(), fc.constant(null))
  const node = fc.dictionary(fc.string({ minLength: 1, maxLength: 4 }), value, { maxKeys: 6 })

  it('are the same as themselves with every card’s keys shuffled', () => {
    fc.assert(
      fc.property(fc.array(node, { maxLength: 5 }), (nodes) => {
        const shuffled = nodes.map((each) => Object.fromEntries(Object.entries(each).reverse()))
        expect(sameBoard(board(nodes), board(shuffled))).toBe(true)
      })
    )
  })

  it('differ from themselves with one card more', () => {
    fc.assert(
      fc.property(fc.array(node, { maxLength: 5 }), node, (nodes, extra) => {
        expect(sameBoard(board(nodes), board([...nodes, extra]))).toBe(false)
      })
    )
  })
})
