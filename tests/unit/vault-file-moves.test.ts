/**
 * A note keeps the pictures and files it shows when their folder is renamed or moved (PROGRESS.md decision 441).
 * Stone finds a picture by its path from the vault's root, and a rename or a move rewrote links to notes only, so
 * renaming the folder `Pics` left every picture a note showed by path missing. Notes do not list the pictures they
 * show in markdown, `![a cat](Pics/cat.png)`, so such a move reads every note. A temporary vault.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Vault } from '../../src/main/vault/store'

let root: string
let vault: Vault

const SHOW = '# Show\n\n![[cat.png]]\n\n![a cat](Pics/cat.png)\n\n![[Pics/cat.png|200]]\n\n[scan](/Pics/Scan%201.pdf)\n'
const INSIDE = '# Inside\n\n![c](/Pics/cat.png)\n'

const read = (relPath: string): string => fs.readFileSync(path.join(root, ...relPath.split('/')), 'utf8')

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-file-moves-'))
  fs.mkdirSync(path.join(root, 'Pics'))
  fs.mkdirSync(path.join(root, 'Archive'))
  fs.writeFileSync(path.join(root, 'Pics', 'cat.png'), 'png')
  fs.writeFileSync(path.join(root, 'Pics', 'Scan 1.pdf'), 'pdf')
  fs.writeFileSync(path.join(root, 'Pics', 'Inside.md'), INSIDE)
  fs.writeFileSync(path.join(root, 'Show.md'), SHOW)
  fs.writeFileSync(path.join(root, 'Plain.md'), '# Plain\n\nNo pictures.\n')
  vault = new Vault()
  await vault.open(root)
})

afterEach(async () => {
  await vault.close()
  fs.rmSync(root, { recursive: true, force: true })
})

describe('the pictures and files a note shows, when their folder is renamed or moved (decision 441)', () => {
  it('follow a folder renamed, from a note outside it and one inside it', async () => {
    expect(await vault.renameFolder('Pics', 'Media')).toEqual({ relPath: 'Media' })
    expect(read('Show.md')).toBe(SHOW.replace(/Pics\//g, 'Media/'))
    expect(read('Media/Inside.md')).toBe(INSIDE.replace('/Pics/', '/Media/'))
    expect(read('Plain.md')).toBe('# Plain\n\nNo pictures.\n')
  })

  it('follow a folder moved into another', async () => {
    expect(await vault.moveNote('Pics', 'Archive')).toEqual({ relPath: 'Archive/Pics' })
    expect(read('Show.md')).toBe(SHOW.replace(/Pics\//g, 'Archive/Pics/'))
  })
})
