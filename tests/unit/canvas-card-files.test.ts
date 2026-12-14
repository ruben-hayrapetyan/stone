/**
 * The files a board's toolbar offers as cards besides notes: its pictures, PDFs and other boards (PROGRESS.md decision
 * 610, the third audit's canvas-views 24, built as the user chose on 2026-12-14). "Note card" offered notes alone, so
 * a picture, a PDF or a board, which a card can show, could not be put on a board from it. A temporary folder holding
 * a vault.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { listCardFiles } from '../../src/main/canvas'
import { isCardFile, webAddress } from '../../src/shared/card-files'

let vault: string

beforeEach(() => {
  vault = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-card-files-'))
})

afterEach(() => {
  fs.rmSync(vault, { recursive: true, force: true })
})

function files(relPaths: string[]): void {
  for (const relPath of relPaths) {
    fs.mkdirSync(path.dirname(path.join(vault, relPath)), { recursive: true })
    fs.writeFileSync(path.join(vault, relPath), 'x')
  }
}

describe('a file a board can show as a card besides a note (decision 610)', () => {
  it('is a picture, a PDF or a board', () => {
    expect(['beach.png', 'Shot.JPEG', 'map.svg', 'Report.pdf', 'Plan.canvas'].map(isCardFile)).toEqual([
      true,
      true,
      true,
      true,
      true
    ])
  })

  it('is not a note, a sound, a film or another file', () => {
    expect(['Plan.md', 'Plan', 'song.mp3', 'clip.mp4', 'data.csv'].map(isCardFile)).toEqual([
      false,
      false,
      false,
      false,
      false
    ])
  })
})

describe('the files a board offers as cards (decision 610)', () => {
  it('are the vault’s pictures, PDFs and boards, in folders too, by path', async () => {
    files(['Plan.md', 'beach.png', 'Docs/Report.pdf', 'Boards/Other.canvas', 'song.mp3'])
    expect(await listCardFiles(vault)).toEqual(['Boards/Other.canvas', 'Docs/Report.pdf', 'beach.png'])
  })

  it('leave out what is in Stone’s own folders, the trash and other hidden folders', async () => {
    files(['.stone/trash/old.png', '.git/x.pdf', '.obsidian/a.canvas', 'kept.png'])
    expect(await listCardFiles(vault)).toEqual(['kept.png'])
  })

  it('are none in an empty vault', async () => {
    expect(await listCardFiles(vault)).toEqual([])
  })
})

describe('the address typed for a web page card (decision 610)', () => {
  it('is kept as typed when it is a web address, its spaces at the ends cut', () => {
    expect(webAddress('https://example.org/a')).toBe('https://example.org/a')
    expect(webAddress('  HTTP://example.org ')).toBe('HTTP://example.org')
  })

  it('is made a secure web address when it names a site without saying so', () => {
    expect(webAddress('example.org/page')).toBe('https://example.org/page')
    expect(webAddress('www.example.org')).toBe('https://www.example.org')
    expect(webAddress('example.org:8080/x')).toBe('https://example.org:8080/x')
  })

  it('is none for an empty answer, words, a name with no dot, or a link of another kind', () => {
    expect(['', '   ', 'two words.org', 'intranet', 'mailto:a@b.org', 'file:///etc/hosts', 'javascript:x.y']
      .map(webAddress)).toEqual([null, null, null, null, null, null, null])
  })
})
