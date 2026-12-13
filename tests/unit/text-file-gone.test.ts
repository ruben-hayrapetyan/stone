/**
 * A text file deleted outside Stone is not written back (PROGRESS.md decision 458). A code or text file open in a
 * pane and deleted elsewhere, by a sync or in Finder, was made again by the next keystroke, undoing the deletion; a
 * note and, since decision 455, a canvas were already held back. A temporary folder holding a vault.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { writeTextFile } from '../../src/main/text-files'

let vault: string

beforeEach(() => {
  vault = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-text-gone-'))
})

afterEach(() => {
  fs.rmSync(vault, { recursive: true, force: true })
})

describe('a text file no longer on disk (decision 458)', () => {
  it('is not written back by a change made to it, and the change is refused saying why', async () => {
    fs.mkdirSync(path.join(vault, 'src'))
    await expect(writeTextFile(path.join(vault, 'src', 'tool.py'), 'y = 2\n', vault, [])).rejects.toThrow(
      '"tool.py" is no longer on disk, so this change was not saved.'
    )
    expect(fs.readdirSync(path.join(vault, 'src'))).toEqual([])
  })

  it('is still written while it is there', async () => {
    fs.writeFileSync(path.join(vault, 'tool.py'), 'x = 1\n')
    await writeTextFile(path.join(vault, 'tool.py'), 'y = 2\n', vault, [])
    expect(fs.readFileSync(path.join(vault, 'tool.py'), 'utf8')).toBe('y = 2\n')
  })
})
