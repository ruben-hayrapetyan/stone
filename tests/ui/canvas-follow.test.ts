/**
 * A canvas card follows its file when the file is renamed or moved (PROGRESS.md decision 212). A rename
 * rewrote the links in notes but left a canvas pointing at the old path, so the card went blank.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const card = (id: string, file: string, y: number): object => ({ id, type: 'file', file, x: 0, y, width: 280, height: 160 })

beforeAll(() => {
  writeVault(vault, {
    'Notes/Site (3).md': '# Site\n\nThe site note.\n',
    'Pics/a.png': 'not really a picture',
    'Board.canvas': JSON.stringify({
      nodes: [card('note', 'Notes/Site (3).md', 0), card('pic', 'Pics/a.png', 200), { id: 'text', type: 'text', text: 'Hello', x: 300, y: 0, width: 250, height: 100 }],
      edges: [{ id: 'edge', fromNode: 'note', toNode: 'text' }]
    })
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const cardFiles = (): string[] => {
  const board = JSON.parse(fs.readFileSync(path.join(vault, 'Board.canvas'), 'utf8')) as { nodes: { file?: string }[] }
  return board.nodes.map((node) => node.file ?? '-')
}

describe('a canvas card when its file moves (decision 212)', () => {
  it('follows a note that is renamed', async () => {
    ok(dir, 'call', 'renameNote', JSON.stringify('Notes/Site (3).md'), JSON.stringify('Site three'))
    expect(await until(cardFiles, (files) => files[0] !== 'Notes/Site (3).md')).toEqual(['Notes/Site three.md', 'Pics/a.png', '-'])
  })

  it('follows a picture whose folder is renamed', async () => {
    ok(dir, 'call', 'renameFolder', JSON.stringify('Pics'), JSON.stringify('Media'))
    expect(await until(cardFiles, (files) => files[1] !== 'Pics/a.png')).toEqual(['Notes/Site three.md', 'Media/a.png', '-'])
  })

  it('follows a note moved to another folder, and still shows it', async () => {
    ok(dir, 'call', 'moveNote', JSON.stringify('Notes/Site three.md'), JSON.stringify(''))
    expect(await until(cardFiles, (files) => files[0] !== 'Notes/Site three.md')).toEqual(['Site three.md', 'Media/a.png', '-'])
    ok(dir, 'run', 'view-canvas')
    await until(() => ok(dir, 'eval', "document.querySelector('.canvasview')?.innerText ?? ''").value as string, (text) => text.includes('The site note.'))
  })
})
