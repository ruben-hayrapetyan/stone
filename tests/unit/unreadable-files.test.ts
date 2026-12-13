/**
 * Stone does not write over comments or a canvas it could not read (PROGRESS.md decision 269), as it does not
 * write over a settings.json it could not read. Both readers took a file that did not parse as empty, so the
 * next change wrote the empty list or board back with the change on it: one comment added, or one card, and
 * everything the file held was gone. A temporary folder.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { addComment, carryComments, listComments, removeComment, updateComment } from '../../src/main/comments'
import { readCanvas, writeCanvas } from '../../src/main/canvas'

let root: string

const COMMENT = { id: 'c1', relPath: 'Plan.md', anchor: 'Ship it.', body: 'Kept', createdAt: 1, resolved: false }
const BROKEN_COMMENTS = `[${JSON.stringify(COMMENT)},]`
const CARD = { id: 'a', type: 'text', text: 'Kept', x: 0, y: 0, width: 100, height: 50 }
const BROKEN_CANVAS = `{"nodes": [${JSON.stringify(CARD)},], "edges": []}`
const BOARD = { nodes: [{ ...CARD, text: 'New' }], edges: [] }

const commentsFile = (): string => path.join(root, '.stone', 'comments.json')
const canvasFile = (name: string): string => path.join(root, name)
const bodies = async (): Promise<string[]> => (await listComments(root, 'Plan.md')).map((comment) => comment.body)

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-unreadable-'))
  fs.mkdirSync(path.join(root, '.stone'))
})

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

describe('comments Stone cannot read (decision 269)', () => {
  beforeEach(() => {
    fs.writeFileSync(commentsFile(), BROKEN_COMMENTS)
  })

  it('are not written over by a new comment, which says why', async () => {
    await expect(addComment(root, 'Plan.md', 'Ship it.', 'New')).rejects.toThrow(
      ".stone/comments.json could not be read, so Stone won't change it until it is fixed."
    )
    expect(fs.readFileSync(commentsFile(), 'utf8')).toBe(BROKEN_COMMENTS)
  })

  it('are not written over by a change, a removal or a move', async () => {
    await expect(updateComment(root, 'c1', { resolved: true })).rejects.toThrow(/could not be read/)
    await expect(removeComment(root, 'c1')).rejects.toThrow(/could not be read/)
    await expect(carryComments(root, new Map([['Plan.md', 'Roadmap.md']]))).rejects.toThrow(/could not be read/)
    expect(fs.readFileSync(commentsFile(), 'utf8')).toBe(BROKEN_COMMENTS)
  })

  it('show as none, as before', async () => {
    expect(await bodies()).toEqual([])
    fs.writeFileSync(commentsFile(), '{"not": "a list"}')
    expect(await bodies()).toEqual([])
    await expect(addComment(root, 'Plan.md', 'Ship it.', 'New')).rejects.toThrow(/could not be read/)
  })
})

describe('comments Stone can read', () => {
  it('take a new comment when there is no file yet, or an empty one', async () => {
    await addComment(root, 'Plan.md', 'Ship it.', 'First')
    expect(await bodies()).toEqual(['First'])
    fs.writeFileSync(commentsFile(), '  \n')
    await addComment(root, 'Plan.md', 'Ship it.', 'Second')
    expect(await bodies()).toEqual(['Second'])
  })
})

describe('a canvas Stone cannot read (decision 269)', () => {
  it('opens empty, as before, and is not written over, which says why', async () => {
    fs.writeFileSync(canvasFile('Board.canvas'), BROKEN_CANVAS)
    expect(await readCanvas(root, 'Board.canvas')).toEqual({ nodes: [], edges: [] })
    await expect(writeCanvas(root, 'Board.canvas', BOARD)).rejects.toThrow(
      '"Board.canvas" could not be read, so Stone won\'t change it until it is fixed.'
    )
    expect(fs.readFileSync(canvasFile('Board.canvas'), 'utf8')).toBe(BROKEN_CANVAS)
  })

  it('is not written over when it holds something other than a board', async () => {
    fs.writeFileSync(canvasFile('List.canvas'), '[1, 2]')
    await expect(writeCanvas(root, 'List.canvas', BOARD)).rejects.toThrow(/could not be read/)
    expect(fs.readFileSync(canvasFile('List.canvas'), 'utf8')).toBe('[1, 2]')
  })
})

describe('a canvas Stone can read', () => {
  // A board that is not there is not made by a change to it, since one deleted while open came back so; a new board
  // is made by createCanvas (decision 455).
  it('is written, and so is an empty file', async () => {
    fs.writeFileSync(canvasFile('Board.canvas'), JSON.stringify({ nodes: [CARD], edges: [] }))
    fs.writeFileSync(canvasFile('Empty.canvas'), '')
    for (const name of ['Board.canvas', 'Empty.canvas']) {
      await writeCanvas(root, name, BOARD)
      expect(await readCanvas(root, name)).toEqual(BOARD)
    }
  })
})
