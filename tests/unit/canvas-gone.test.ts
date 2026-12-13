/**
 * A canvas deleted or moved outside Stone is not written back (PROGRESS.md decision 455). A board open in Stone and
 * deleted elsewhere, by a sync or in Finder, was made again by the next change made to it, undoing the deletion; one
 * renamed elsewhere came back under its old name beside the new one. A note deleted while open was already held back
 * this way. A temporary folder holding a vault.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createCanvas, writeCanvas } from '../../src/main/canvas'

let vault: string
const card = { id: 'a', type: 'text' as const, text: 'Moved', x: 40, y: 0, width: 200, height: 100 }
const board = { nodes: [card], edges: [] }

beforeEach(() => {
  vault = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-canvas-gone-'))
})

afterEach(() => {
  fs.rmSync(vault, { recursive: true, force: true })
})

describe('a canvas no longer on disk (decision 455)', () => {
  it('is not written back by a change made to it, and the change is refused saying why', async () => {
    await expect(writeCanvas(vault, 'Boards/Board.canvas', board)).rejects.toThrow(
      '"Board.canvas" is no longer on disk, so this change was not saved.'
    )
    expect(fs.readdirSync(vault)).toEqual([])
  })

  it('is still written over while it is there', async () => {
    fs.writeFileSync(path.join(vault, 'Board.canvas'), '{"nodes":[],"edges":[]}')
    await writeCanvas(vault, 'Board.canvas', board)
    expect(JSON.parse(fs.readFileSync(path.join(vault, 'Board.canvas'), 'utf8')).nodes[0].text).toBe('Moved')
  })

  it('is still made when a new one is asked for', async () => {
    expect(await createCanvas(vault, 'Boards', 'Plan')).toEqual({ relPath: 'Boards/Plan.canvas' })
    const made = fs.readFileSync(path.join(vault, 'Boards', 'Plan.canvas'), 'utf8')
    expect(JSON.parse(made)).toEqual({ nodes: [], edges: [] })
  })
})
