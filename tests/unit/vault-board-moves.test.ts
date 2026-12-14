/**
 * A board renamed or moved keeps the links and the cards that show it (PROGRESS.md decision 579, for renaming and
 * moving a board in the tree). A move rewrote links by path to a file other than a note (decision 441), but not a
 * link by its name alone once the name changed, nor a card on another board, which followed only a moved folder or
 * note. A temporary vault.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Vault } from '../../src/main/vault/store'

let root: string
let vault: Vault

const NOTE = 'See [[Main.canvas]] and [[Boards/Main.canvas]].\n'
const card = (file: string) => ({ id: 'c', type: 'file', file, x: 0, y: 0, width: 200, height: 100 })

const read = (relPath: string): string => fs.readFileSync(path.join(root, ...relPath.split('/')), 'utf8')
const cardOn = (relPath: string): string => JSON.parse(read(relPath)).nodes[0].file

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-board-moves-'))
  fs.mkdirSync(path.join(root, 'Boards'))
  fs.mkdirSync(path.join(root, 'Archive'))
  fs.writeFileSync(path.join(root, 'Boards', 'Main.canvas'), JSON.stringify({ nodes: [], edges: [] }))
  fs.writeFileSync(path.join(root, 'Other.canvas'), JSON.stringify({ nodes: [card('Boards/Main.canvas')], edges: [] }))
  fs.writeFileSync(path.join(root, 'Note.md'), NOTE)
  vault = new Vault()
  await vault.open(root)
})

afterEach(async () => {
  await vault.close()
  fs.rmSync(root, { recursive: true, force: true })
})

describe('a board renamed or moved (decision 579)', () => {
  it('when renamed, takes its links by name and by path, and the card on another board, with it', async () => {
    expect(await vault.movePath('Boards/Main.canvas', 'Boards/Plan.canvas')).toEqual({ relPath: 'Boards/Plan.canvas' })
    expect(read('Note.md')).toBe('See [[Plan.canvas]] and [[Boards/Plan.canvas]].\n')
    expect(cardOn('Other.canvas')).toBe('Boards/Plan.canvas')
  })

  it('when moved, takes its links by path and the card with it, and leaves its links by name', async () => {
    expect(await vault.movePath('Boards/Main.canvas', 'Archive/Main.canvas')).toEqual({ relPath: 'Archive/Main.canvas' })
    expect(read('Note.md')).toBe('See [[Main.canvas]] and [[Archive/Main.canvas]].\n')
    expect(cardOn('Other.canvas')).toBe('Archive/Main.canvas')
  })
})
