/**
 * A canvas card follows its file when the file is renamed or moved (PROGRESS.md decision 212). A temporary vault.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Vault } from '../../src/main/vault/store'

let root: string
let vault: Vault

const card = (id: string, file: string): object => ({ id, type: 'file', file, x: 0, y: 0, width: 280, height: 160 })
const BOARD = JSON.stringify({ nodes: [card('note', 'Notes/Plan.md'), card('pic', 'Pics/a.png')], edges: [] })
const UNRELATED = '{"nodes":[{"id":"x","type":"file","file":"Other.md","x":0,"y":0,"width":1,"height":1}],"edges":[]}'
const BROKEN = '{"nodes": [ this is not json'

const read = (relPath: string): string => fs.readFileSync(path.join(root, relPath), 'utf8')
const cardFiles = (relPath: string): string[] => (JSON.parse(read(relPath)) as { nodes: { file: string }[] }).nodes.map((n) => n.file)

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-canvas-rename-'))
  for (const folder of ['Notes', 'Pics', 'Boards']) fs.mkdirSync(path.join(root, folder))
  fs.writeFileSync(path.join(root, 'Notes', 'Plan.md'), '# Plan\n')
  fs.writeFileSync(path.join(root, 'Other.md'), 'Other.\n')
  fs.writeFileSync(path.join(root, 'Pics', 'a.png'), 'png')
  fs.writeFileSync(path.join(root, 'Boards', 'Board.canvas'), BOARD)
  fs.writeFileSync(path.join(root, 'Unrelated.canvas'), UNRELATED)
  fs.writeFileSync(path.join(root, 'Broken.canvas'), BROKEN)
  vault = new Vault()
  await vault.open(root)
})

afterEach(async () => {
  await vault.close()
  fs.rmSync(root, { recursive: true, force: true })
})

describe('a canvas card when its file moves (decision 212)', () => {
  it('follows a renamed note, in a canvas in any folder', async () => {
    await vault.renameNote('Notes/Plan.md', 'Launch plan')
    expect(cardFiles('Boards/Board.canvas')).toEqual(['Notes/Launch plan.md', 'Pics/a.png'])
  })

  it('follows a note moved to another folder', async () => {
    await vault.moveNote('Notes/Plan.md', 'Pics')
    expect(cardFiles('Boards/Board.canvas')).toEqual(['Pics/Plan.md', 'Pics/a.png'])
  })

  it('follows a picture whose folder is renamed', async () => {
    await vault.renameFolder('Pics', 'Media')
    expect(cardFiles('Boards/Board.canvas')).toEqual(['Notes/Plan.md', 'Media/a.png'])
  })

  it('leaves a canvas with no card for a moved file, and one that does not parse, exactly as they were', async () => {
    await vault.renameNote('Notes/Plan.md', 'Launch plan')
    await vault.renameFolder('Pics', 'Media')
    expect(read('Unrelated.canvas')).toBe(UNRELATED)
    expect(read('Broken.canvas')).toBe(BROKEN)
  })
})

describe('a canvas card that names its note in another case, or without .md, when the note moves (decision 462)', () => {
  const ROUGH = JSON.stringify({ nodes: [card('a', 'notes/plan.md'), card('b', 'Notes/Plan')], edges: [] })

  it('follows a renamed note, as the card found it', async () => {
    fs.writeFileSync(path.join(root, 'Rough.canvas'), ROUGH)
    await vault.renameNote('Notes/Plan.md', 'Launch plan')
    expect(cardFiles('Rough.canvas')).toEqual(['Notes/Launch plan.md', 'Notes/Launch plan.md'])
  })

  it('follows a note moved to another folder, and one whose folder is renamed', async () => {
    fs.writeFileSync(path.join(root, 'Rough.canvas'), ROUGH)
    await vault.moveNote('Notes/Plan.md', 'Pics')
    expect(cardFiles('Rough.canvas')).toEqual(['Pics/Plan.md', 'Pics/Plan.md'])
    fs.writeFileSync(path.join(root, 'Rough.canvas'), JSON.stringify({ nodes: [card('a', 'pics/plan')], edges: [] }))
    await vault.renameFolder('Pics', 'Media')
    expect(cardFiles('Rough.canvas')).toEqual(['Media/Plan.md'])
  })
})
