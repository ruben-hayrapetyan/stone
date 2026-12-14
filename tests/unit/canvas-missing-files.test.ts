/**
 * The cards on a board whose files are gone (PROGRESS.md decision 585, the third audit's canvas-views 22). A card for
 * a PDF or another board that is not in the vault looked like one that is; only a missing note's card said so. Main
 * says which files a board's cards name are not there. A temporary vault.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { missingFiles } from '../../src/main/canvas'

let vault: string

beforeAll(() => {
  vault = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-missing-cards-'))
  fs.mkdirSync(path.join(vault, 'Docs'))
  fs.writeFileSync(path.join(vault, 'Docs', 'here.pdf'), 'pdf')
  fs.writeFileSync(path.join(vault, 'Here.canvas'), '{}')
})

afterAll(() => {
  fs.rmSync(vault, { recursive: true, force: true })
})

describe('the files a board names that are not in the vault (decision 585)', () => {
  it('are the ones not on disk, a PDF and a board alike', async () => {
    const named = ['Docs/here.pdf', 'Docs/spec.pdf', 'Here.canvas', 'Gone.canvas']
    expect(await missingFiles(vault, named)).toEqual(['Docs/spec.pdf', 'Gone.canvas'])
  })

  it('count a folder and a path outside the vault as missing, as neither can be shown on a card', async () => {
    expect(await missingFiles(vault, ['Docs', '../outside.pdf'])).toEqual(['Docs', '../outside.pdf'])
  })

  it('are none for a board with no file cards', async () => {
    expect(await missingFiles(vault, [])).toEqual([])
  })
})
