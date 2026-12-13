/**
 * A board changed on disk while a change made to it in Stone waited to be written is kept, as a conflict copy beside
 * it (PROGRESS.md decision 465). A sync bringing a card added on another machine, while a card was being moved here,
 * lost it to the next write, with nothing said, where a note's change is kept as a conflict copy (decision 122). A
 * temporary folder holding a vault.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { writeCanvas } from '../../src/main/canvas'
import type { CanvasData } from '../../src/shared/types'

let vault: string

beforeEach(() => {
  vault = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-canvas-conflict-'))
})

afterEach(() => {
  fs.rmSync(vault, { recursive: true, force: true })
})

const card = (id: string, x = 0): CanvasData['nodes'][number] =>
  ({ id, type: 'text', text: id, x, y: 0, width: 200, height: 80 }) as CanvasData['nodes'][number]
const board = (...nodes: CanvasData['nodes']): CanvasData => ({ nodes, edges: [] })
const onDisk = (data: object): void => fs.writeFileSync(path.join(vault, 'Race.canvas'), JSON.stringify(data))
const others = (): string[] => fs.readdirSync(vault).filter((name) => name !== 'Race.canvas')
const cards = (name: string): string[] =>
  (JSON.parse(fs.readFileSync(path.join(vault, name), 'utf8')) as CanvasData).nodes.map((node) => node.id)

describe('a board written over a change made on disk since its change began (decision 465)', () => {
  it('keeps that change in a conflict copy beside it, writes the change, and names the copy', async () => {
    onDisk(board(card('mine'), card('theirs', 400)))
    const result = await writeCanvas(vault, 'Race.canvas', board(card('mine', 200)), board(card('mine')))
    expect(cards('Race.canvas')).toEqual(['mine'])
    expect(others()).toEqual([result.conflictCopy])
    expect(result.conflictCopy).toMatch(/^Race \(conflict \d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\)\.canvas$/)
    expect(cards(result.conflictCopy!)).toEqual(['mine', 'theirs'])
  })
})

describe('a board whose disk still holds what its change began on (decision 465)', () => {
  it('is written with no copy, though the file holds its keys in another order', async () => {
    onDisk({ edges: [], nodes: [{ height: 80, width: 200, y: 0, x: 0, text: 'mine', type: 'text', id: 'mine' }] })
    expect(await writeCanvas(vault, 'Race.canvas', board(card('mine', 200)), board(card('mine')))).toEqual({})
    expect(others()).toEqual([])
  })

  it('is written with no copy when given nothing to compare with, as a rename’s change to its cards is', async () => {
    onDisk(board(card('theirs')))
    expect(await writeCanvas(vault, 'Race.canvas', board(card('mine')))).toEqual({})
    expect(others()).toEqual([])
  })
})
