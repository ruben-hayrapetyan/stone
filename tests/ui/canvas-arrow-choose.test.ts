/**
 * An arrow on a board is chosen by a click and deleted with Delete, its cards and the other arrows kept (PROGRESS.md
 * decision 573, the third audit's canvas-views 7, as the user answered). The arrows took no pointer, so a click on one
 * chose nothing, and the only way to remove an arrow was to delete one of its cards, with the card's other arrows.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

const text = (id: string, x: number, y: number) =>
  ({ id, type: 'text', text: id.toUpperCase(), x, y, width: 160, height: 80 })

beforeAll(() => {
  const board = {
    nodes: [text('a', 0, 0), text('b', 400, 0), text('c', 400, 300)],
    edges: [
      { id: 'ab', fromNode: 'a', fromSide: 'right', toNode: 'b', toSide: 'left' },
      { id: 'ac', fromNode: 'a', fromSide: 'bottom', toNode: 'c', toSide: 'left' }
    ]
  }
  writeVault(vault, { 'Board.canvas': JSON.stringify(board, null, '\t') })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'run', 'view-canvas')
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const onDisk = (): { nodes: { id: string }[]; edges: { id: string }[] } =>
  JSON.parse(fs.readFileSync(path.join(vault, 'Board.canvas'), 'utf8'))
const ids = (items: { id: string }[]): string[] => items.map((item) => item.id).sort()

const arrowAt = (id: string): number => onDisk().edges.findIndex((edge) => edge.id === id)

/** The middle of an arrow's line on screen, where a person would click it; arrows are drawn in the file's order. */
const middleOf = (id: string): string =>
  evalIn<number[]>(`(() => {
    const line = document.querySelectorAll('.canvasview__edges > g')[${arrowAt(id)}].querySelector('path')
    const middle = line.getPointAtLength(line.getTotalLength() / 2)
    const point = new DOMPoint(middle.x, middle.y).matrixTransform(line.getScreenCTM())
    return [Math.round(point.x), Math.round(point.y)]
  })()`).join(',')

const chosen = (): string[] =>
  evalIn<string[]>(
    "[...document.querySelectorAll('[data-edge-id][data-selected=\"true\"]')].map((g) => g.dataset.edgeId)"
  )

describe('an arrow on a board (third audit, canvas-views 7)', () => {
  it('is chosen by a click on its line, and let go by Escape', async () => {
    await until(() => evalIn<number>("document.querySelectorAll('.cnode').length"), (count) => count === 3, 15_000)
    ok(dir, 'click', middleOf('ab'))
    expect(chosen()).toEqual(['ab'])
    expect(evalIn<number>("document.querySelectorAll('.cnode[data-selected=\"true\"]').length")).toBe(0)
    ok(dir, 'press', 'Escape')
    expect(chosen()).toEqual([])
  })

  it('is deleted with Delete, its cards and the other arrow kept, and comes back with Undo', async () => {
    ok(dir, 'click', middleOf('ab'))
    ok(dir, 'press', 'Delete')
    const after = await until(onDisk, (board) => board.edges.length === 1)
    expect(ids(after.edges)).toEqual(['ac'])
    expect(ids(after.nodes)).toEqual(['a', 'b', 'c'])
    ok(dir, 'click', 'css=.toast >> text=Undo')
    const back = await until(onDisk, (board) => board.edges.length === 2)
    expect(ids(back.edges)).toEqual(['ab', 'ac'])
  })

  it('takes a colour from the swatches while chosen', async () => {
    ok(dir, 'click', middleOf('ac'))
    ok(dir, 'click', 'label=Colour 4')
    const coloured = await until(onDisk, (board) => board.edges.some((edge) => 'color' in edge))
    expect(coloured.edges.filter((edge) => 'color' in edge).map((edge) => edge.id)).toEqual(['ac'])
  })
})
