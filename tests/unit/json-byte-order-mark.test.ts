/**
 * A settings file, a canvas, comments or a plugin's manifest that starts with a byte-order mark, as older Windows
 * Notepad writes, is read as the same file without one (PROGRESS.md decision 285). JSON refuses the mark, so a
 * settings.json saved in Notepad was "an error at line 1, column 1", on a character no one can see, and Stone
 * would not change it; a canvas opened empty and refused every card. A temporary folder.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readSettingsText } from '../../src/main/settings-file'
import { readCanvas, writeCanvas } from '../../src/main/canvas'
import { addComment, listComments } from '../../src/main/comments'
import { discoverPlugins } from '../../src/main/plugins'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

const MARK = '\uFEFF'
const CARD = { id: 'a', type: 'text', text: 'Kept', x: 0, y: 0, width: 100, height: 50 }
const COMMENT = { id: 'c1', relPath: 'Plan.md', anchor: 'Ship it.', body: 'Kept', createdAt: 1, resolved: false }

let root: string

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-json-mark-'))
  fs.mkdirSync(path.join(root, '.stone'))
})

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

describe('a JSON file that starts with a byte-order mark (decision 285)', () => {
  it('is a settings.json with no problem', () => {
    expect(readSettingsText(`${MARK}{"editorFontSize": 20}`, { editorFontSize: 16 })).toEqual({ settings: { editorFontSize: 20 }, problem: null })
  })

  it('counts a mistake’s column from the first character that can be seen', () => {
    const { settings, problem } = readSettingsText(`${MARK}{"vimMode": true,, "editorFontSize": 20}`, { vimMode: false, editorFontSize: 16 })
    expect(settings).toEqual({ vimMode: true, editorFontSize: 20 })
    expect(problem).toMatchObject({ line: 1, column: 18, writable: true })
  })

  it('is a canvas with its cards, which takes a new one', async () => {
    fs.writeFileSync(path.join(root, 'Board.canvas'), MARK + JSON.stringify({ nodes: [CARD], edges: [] }))
    expect((await readCanvas(root, 'Board.canvas')).nodes).toEqual([CARD])
    const board = { nodes: [CARD, { ...CARD, id: 'b', text: 'New' }], edges: [] }
    await writeCanvas(root, 'Board.canvas', board)
    expect(JSON.parse(fs.readFileSync(path.join(root, 'Board.canvas'), 'utf8'))).toEqual(board)
  })

  it('is comments that are shown, and kept when one is added', async () => {
    fs.writeFileSync(path.join(root, '.stone', 'comments.json'), MARK + JSON.stringify([COMMENT]))
    expect((await listComments(root, 'Plan.md')).map((comment) => comment.body)).toEqual(['Kept'])
    await addComment(root, 'Plan.md', 'Ship it.', 'New')
    expect((await listComments(root, 'Plan.md')).map((comment) => comment.body)).toEqual(['Kept', 'New'])
  })

  it('is a plugin’s manifest', async () => {
    const plugin = path.join(root, '.stone', 'plugins', 'counter')
    fs.mkdirSync(plugin, { recursive: true })
    fs.writeFileSync(path.join(plugin, 'manifest.json'), `${MARK}{"id": "counter", "name": "Word counter"}`)
    fs.writeFileSync(path.join(plugin, 'main.js'), '')
    expect(await discoverPlugins(root, [])).toMatchObject([{ id: 'counter', name: 'Word counter', error: null }])
  })
})
