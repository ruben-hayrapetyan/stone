/**
 * Saving a canvas keeps every key its file holds beside its cards and arrows, such as the `metadata` the Advanced
 * Canvas plugin writes (PROGRESS.md decision 320). Stone wrote the cards and arrows alone, so the first card moved
 * threw the rest away.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import fc from 'fast-check'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { writeCanvas } from '../../src/main/canvas'
import { canvasText } from '../../src/shared/canvas-text'
import type { CanvasData } from '../../src/shared/types'

const BOARD: CanvasData = {
  nodes: [{ id: 'a', type: 'text', text: 'Moved', x: 40, y: 0, width: 200, height: 80 }],
  edges: []
}

const METADATA = { version: '1.0-1.0', frontmatter: { tags: ['plan'] } }

describe('the text a canvas is saved as (decision 320)', () => {
  it('keeps every other key its file held, where it held it', () => {
    const before = JSON.stringify({ metadata: METADATA, nodes: [], edges: [] })
    expect(canvasText(before, BOARD)).toBe(JSON.stringify({ metadata: METADATA, ...BOARD }, null, 2))
  })

  it('is the cards and arrows alone for a new or empty file', () => {
    expect(canvasText('', BOARD)).toBe(JSON.stringify(BOARD, null, 2))
    expect(canvasText('  \n', BOARD)).toBe(JSON.stringify(BOARD, null, 2))
  })

  it('reads a file that begins with a byte order mark', () => {
    expect(JSON.parse(canvasText(`﻿${JSON.stringify({ metadata: METADATA })}`, BOARD))).toEqual({
      metadata: METADATA,
      ...BOARD
    })
  })

  it('writes the cards and arrows alone over text that is not a board', () => {
    expect(canvasText('[1, 2]', BOARD)).toBe(JSON.stringify(BOARD, null, 2))
    expect(canvasText('null', BOARD)).toBe(JSON.stringify(BOARD, null, 2))
    expect(canvasText('{ not json', BOARD)).toBe(JSON.stringify(BOARD, null, 2))
  })
})

describe('saving a canvas in a vault (decision 320)', () => {
  let root = ''

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-canvas-keys-'))
  })

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true })
  })

  it('keeps the metadata a plugin wrote', async () => {
    fs.writeFileSync(path.join(root, 'Board.canvas'), JSON.stringify({ nodes: [], edges: [], metadata: METADATA }))
    await writeCanvas(root, 'Board.canvas', BOARD)
    expect(JSON.parse(fs.readFileSync(path.join(root, 'Board.canvas'), 'utf8'))).toEqual({ ...BOARD, metadata: METADATA })
  })
})

describe('the text a canvas is saved as, for any keys its file held (decision 320)', () => {
  const otherKey = fc.string({ minLength: 1, maxLength: 8 }).filter((key) => !['nodes', 'edges', '__proto__'].includes(key))
  const held = fc.dictionary(otherKey, fc.jsonValue(), { maxKeys: 4 })

  it('keeps each of them and holds the new cards and arrows', () => {
    fc.assert(
      fc.property(held, (others) => {
        const saved = JSON.parse(canvasText(JSON.stringify({ ...others, nodes: [{ id: 'old' }], edges: [] }), BOARD))
        expect(saved).toEqual(JSON.parse(JSON.stringify({ ...others, ...BOARD })))
      })
    )
  })
})
