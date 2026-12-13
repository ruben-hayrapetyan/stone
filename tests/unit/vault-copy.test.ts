/**
 * Exporting the whole vault copies every file a note can show, not only the notes (PROGRESS.md decision 213).
 * Temporary folders.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { copyVault } from '../../src/main/vault/copy'

let vault: string
let out: string

const write = (relPath: string, text = relPath): void => {
  fs.mkdirSync(path.dirname(path.join(vault, relPath)), { recursive: true })
  fs.writeFileSync(path.join(vault, relPath), text)
}

/** Every file under a folder, as sorted relative paths. */
const filesIn = (root: string): string[] =>
  (fs.readdirSync(root, { recursive: true, withFileTypes: true }) as fs.Dirent[])
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(root, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
    .sort()

beforeEach(() => {
  vault = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-copy-vault-'))
  out = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-copy-out-'))
  write('Note.md', '![[pic.png]]\n')
  write('Projects/Plan.md')
  write('Attachments/pic.png', 'png bytes')
  write('Board.canvas', '{"nodes":[],"edges":[]}')
  write('Library/Paper.pdf')
  write('.stone/workspace.json')
  write('.git/HEAD')
  write('.trash/Old.md')
  write('Projects/.DS_Store')
})

afterEach(() => {
  fs.rmSync(vault, { recursive: true, force: true })
  fs.rmSync(out, { recursive: true, force: true })
})

describe('a copy of the vault for an export (decision 213)', () => {
  it('holds the notes and every other file beside them, as they were', async () => {
    expect(await copyVault(vault, out)).toEqual({ notes: 2, files: 3, failed: [] })
    expect(filesIn(out)).toEqual(['Attachments/pic.png', 'Board.canvas', 'Library/Paper.pdf', 'Note.md', 'Projects/Plan.md'])
    expect(fs.readFileSync(path.join(out, 'Attachments/pic.png'), 'utf8')).toBe('png bytes')
  })

  it('leaves behind Stone’s own folder, version control, the trash and system files', async () => {
    await copyVault(vault, out)
    expect(filesIn(out).some((file) => /(^|\/)\.(stone|git|trash|DS_Store)\b/.test(file))).toBe(false)
  })

  it('does not copy itself when the export goes into a folder inside the vault', async () => {
    const inside = path.join(vault, 'Exports')
    expect(await copyVault(vault, inside)).toEqual({ notes: 2, files: 3, failed: [] })
    expect(filesIn(inside)).toHaveLength(5)
  })

  it('passes over a file it cannot copy, copies the rest, and names the one left out (decision 477)', async () => {
    // A file where the copy needs a folder stops that one copy, whoever runs the test.
    fs.writeFileSync(path.join(out, 'Projects'), 'in the way')
    expect(await copyVault(vault, out)).toEqual({ notes: 1, files: 3, failed: ['Projects/Plan.md'] })
  })

  it('copies nothing from a vault that cannot be read', async () => {
    expect(await copyVault(path.join(vault, 'missing'), out)).toEqual({ notes: 0, files: 0, failed: [] })
  })
})
