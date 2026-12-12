/**
 * A vault theme saved with a byte-order mark, as older Windows Notepad writes, reaches the page without it
 * (PROGRESS.md decision 286). In front of the first selector the mark made it match nothing, so the theme's first
 * rule, most often its colours, was lost. A temporary folder.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { listThemes, readTheme } from '../../src/main/themes'

const MARK = '\uFEFF'
let vault: string

beforeEach(() => {
  vault = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-themes-'))
  fs.mkdirSync(path.join(vault, 'Themes'))
  fs.writeFileSync(path.join(vault, 'Themes', 'zinc.css'), `${MARK}/* name: Zinc */\n:root { --zinc: 1; }\n`)
})

afterEach(() => {
  fs.rmSync(vault, { recursive: true, force: true })
})

describe('a theme that starts with a byte-order mark (decision 286)', () => {
  it('is read without it', async () => {
    expect(await readTheme(vault, 'Themes/zinc.css')).toBe('/* name: Zinc */\n:root { --zinc: 1; }\n')
  })

  it('is listed by the name its header gives', async () => {
    expect((await listThemes(vault, 'Themes')).map((theme) => theme.name)).toEqual(['Zinc'])
  })
})
