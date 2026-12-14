/**
 * An arrow between two cards in a group shows over the group (PROGRESS.md decision 430). The arrows were drawn
 * before every card, groups included, so a group's background covered each arrow inside it, its label too: a board
 * made in Obsidian, where arrows show over groups, lost the arrows of every grouped part.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

const text = (id: string, x: number, y: number, width: number, height: number) =>
  ({ id, type: 'text', text: id.toUpperCase(), x, y, width, height })

beforeAll(() => {
  const board = {
    nodes: [
      { id: 'plan', type: 'group', label: 'Plan', x: 0, y: 0, width: 800, height: 260 },
      text('a', 40, 60, 160, 100),
      text('b', 600, 60, 160, 100),
      text('d', 40, 400, 100, 60),
      text('e', 660, 400, 100, 60),
      text('c', 340, 380, 120, 100)
    ],
    edges: [
      { id: 'inside', fromNode: 'a', fromSide: 'right', toNode: 'b', toSide: 'left', label: 'needs' },
      { id: 'under', fromNode: 'd', fromSide: 'right', toNode: 'e', toSide: 'left' }
    ]
  }
  writeVault(vault, { 'Board.canvas': JSON.stringify(board, null, '\t') })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'run', 'view-canvas')
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

/**
 * What is drawn on top at the middle of each arrow: the arrow itself, or the card over it. Arrows take no pointer,
 * so for the question they are made to.
 */
const onTop = (): string[] =>
  ok(
    dir,
    'eval',
    `[...document.querySelectorAll('.canvasview__edges > g > path.canvasview__edge')].map((path) => {
      path.style.pointerEvents = 'stroke'
      const middle = path.getPointAtLength(path.getTotalLength() / 2)
      const point = new DOMPoint(middle.x, middle.y).matrixTransform(path.getScreenCTM())
      const top = document.elementFromPoint(point.x, point.y)
      path.style.pointerEvents = ''
      if (top === path || top?.closest('[data-edge-id]') === path.parentElement) return 'arrow'
      return top?.closest('[data-node-id]')?.getAttribute('data-node-id') ?? String(top?.tagName)
    })`
  ).value as string[]

describe('arrows on a canvas with a group (decision 430)', () => {
  it('show over the group, and under a card', async () => {
    expect(await until(onTop, (found) => found.length === 2, 15_000)).toEqual(['arrow', 'c'])
  })
})
