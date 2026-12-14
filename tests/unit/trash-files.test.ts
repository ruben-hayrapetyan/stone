/**
 * A board, or any file that is not a note, goes into the trash and comes back as itself (PROGRESS.md decision 576,
 * for the user's answer to the third audit's canvas-views 8). The trash took notes and folders: a board trashed as a
 * note was listed as one and came back as `Board.canvas.canvas`, and trashed as a folder it was not listed at all.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { deletedAtOf, emptyTrash, listTrash, restoreFromTrash, trashFile } from '../../src/main/vault/trash'

let vault: string

beforeEach(() => {
  vault = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-trash-files-'))
})

afterEach(() => {
  fs.rmSync(vault, { recursive: true, force: true })
})

function write(files: Record<string, string>): void {
  for (const [rel, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(vault, rel)), { recursive: true })
    fs.writeFileSync(path.join(vault, rel), content)
  }
}

const NOON = new Date('2026-11-30T12:00:00.000Z')
const BOARD = '{"nodes":[],"edges":[]}'

describe('a board in the trash (third audit, canvas-views 8)', () => {
  it('goes in under its own extension, is listed as a file by its name, and comes back as itself', async () => {
    write({ 'Boards/Main.canvas': BOARD })
    const trashed = await trashFile(vault, 'Boards/Main.canvas', NOON)
    expect(trashed).toBe('.trash/Main 2026-11-30T12-00-00.canvas')
    expect(fs.existsSync(path.join(vault, 'Boards/Main.canvas'))).toBe(false)
    expect(await listTrash(vault)).toEqual([
      { relPath: trashed, title: 'Main.canvas', kind: 'file', notes: 0, files: 1, deletedAt: NOON.getTime(),
        size: BOARD.length, from: 'Boards' }
    ])
    expect(await restoreFromTrash(vault, trashed, 'Inbox')).toBe('Boards/Main.canvas')
    expect(fs.readFileSync(path.join(vault, 'Boards/Main.canvas'), 'utf8')).toBe(BOARD)
    expect(await listTrash(vault)).toEqual([])
  })

  it('comes back beside a board that took its place, and into the fallback folder with no record', async () => {
    write({ 'Main.canvas': 'old' })
    const trashed = await trashFile(vault, 'Main.canvas', NOON)
    write({ 'Main.canvas': 'new' })
    expect(await restoreFromTrash(vault, trashed, 'Inbox')).toBe('Main 2.canvas')
    write({ '.trash/Lost 2026-11-30T12-00-00.canvas': 'lost' })
    expect(await restoreFromTrash(vault, '.trash/Lost 2026-11-30T12-00-00.canvas', 'Inbox')).toBe('Inbox/Lost.canvas')
  })

  it('reads its time of deletion from its name, extension and all', () => {
    expect(deletedAtOf('Main 2026-11-30T12-00-00.canvas')).toBe(NOON.getTime())
    expect(deletedAtOf('Main 2026-11-30T12-00-00 2.canvas')).toBe(NOON.getTime())
  })

  it('keeps a file named like a record, and leaves out stray files and links Stone did not put there', async () => {
    write({ 'notes.origin': 'mine', '.trash/stray.txt': 'x', '.trash/.DS_Store': '' })
    fs.symlinkSync(path.join(vault, 'notes.origin'), path.join(vault, '.trash/Link 2026-11-30T12-00-00.canvas'))
    await trashFile(vault, 'notes.origin', NOON)
    expect((await listTrash(vault)).map((entry) => entry.title)).toEqual(['notes.origin'])
  })

  it('takes a file with no extension, and gives it back without one', async () => {
    write({ 'Makefile': 'all:' })
    const trashed = await trashFile(vault, 'Makefile', NOON)
    expect((await listTrash(vault)).map((entry) => [entry.title, entry.kind])).toEqual([['Makefile', 'file']])
    expect(await restoreFromTrash(vault, trashed, 'Inbox')).toBe('Makefile')
  })

  it('gives back a note put in the trash without a stamp or a record, as a note', async () => {
    write({ '.trash/Unstamped.md': 'u' })
    expect(await restoreFromTrash(vault, '.trash/Unstamped.md', 'Inbox')).toBe('Inbox/Unstamped.md')
  })

  it('is counted when the trash is emptied', async () => {
    write({ 'Main.canvas': BOARD })
    await trashFile(vault, 'Main.canvas', NOON)
    expect(await emptyTrash(vault)).toBe(1)
    expect(fs.readdirSync(path.join(vault, '.trash'))).toEqual([])
  })

  it('refuses a folder, and a path out of the vault', async () => {
    write({ 'Boards/Main.canvas': BOARD })
    await expect(trashFile(vault, 'Boards', NOON)).rejects.toThrow(/not a file/)
    await expect(trashFile(vault, '../outside.canvas', NOON)).rejects.toThrow(/outside the vault/)
  })
})
