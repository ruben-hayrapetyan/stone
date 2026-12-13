/**
 * A change made on disk to a text file while it was being typed in is kept, as a conflict copy beside it (PROGRESS.md
 * decision 464). A formatter, a sync or `git` changing an open code file while typing waited to be written lost its
 * change to the next write, with nothing said, where a note's is kept as a conflict copy (decision 122). A temporary
 * folder holding a vault.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { writeTextFile } from '../../src/main/text-files'

let vault: string
let file: string

beforeEach(() => {
  vault = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-text-conflict-'))
  file = path.join(vault, 'race.py')
})

afterEach(() => {
  fs.rmSync(vault, { recursive: true, force: true })
})

const others = (): string[] => fs.readdirSync(vault).filter((name) => name !== 'race.py')

describe('a text file written over a change made on disk since its typing began (decision 464)', () => {
  it('keeps that change in a conflict copy beside it, writes the typing, and names the copy', async () => {
    fs.writeFileSync(file, 'a = 1\nc = 3  # from the formatter\n')
    const result = await writeTextFile(file, 'a = 1\n# typed\n', vault, [], 'a = 1\n')
    expect(fs.readFileSync(file, 'utf8')).toBe('a = 1\n# typed\n')
    expect(others()).toEqual([result.conflictCopy])
    expect(result.conflictCopy).toMatch(/^race \(conflict \d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\)\.py$/)
    expect(fs.readFileSync(path.join(vault, result.conflictCopy!), 'utf8')).toBe('a = 1\nc = 3  # from the formatter\n')
  })

  it('names the copy of a file whose name starts with a dot after the whole name', async () => {
    const dotted = path.join(vault, '.prettierrc.json')
    fs.writeFileSync(dotted, '{ "semi": true }\n')
    const result = await writeTextFile(dotted, '{ "semi": false }\n', vault, [], '{}\n')
    expect(result.conflictCopy).toMatch(/^\.prettierrc \(conflict [^)]+\)\.json$/)
  })
})

describe('a text file whose disk still holds the text its typing began on (decision 464)', () => {
  it('is written with no copy, in the line ending it has', async () => {
    fs.writeFileSync(file, 'a = 1\r\nb = 2\r\n')
    const result = await writeTextFile(file, 'a = 1\nb = 2\nc = 3\n', vault, [], 'a = 1\nb = 2\n')
    expect(result).toEqual({})
    expect(fs.readFileSync(file, 'utf8')).toBe('a = 1\r\nb = 2\r\nc = 3\r\n')
    expect(others()).toEqual([])
  })

  it('is written with no copy when given no text to compare with, as for an edit Stone makes elsewhere', async () => {
    fs.writeFileSync(file, 'a = 1\n')
    expect(await writeTextFile(file, 'a = 2\n', vault, [])).toEqual({})
    expect(others()).toEqual([])
  })
})
