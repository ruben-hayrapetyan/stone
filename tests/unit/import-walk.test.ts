/**
 * The files an import reads from the folder it is given (PROGRESS.md decisions 342 and 568). A symbolic link was
 * passed over without a word, a linked folder and a linked note alike, since its entry is neither a folder nor a file,
 * so the notes it led to stayed behind and the links to them led nowhere (third audit, import 18).
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { walk } from '../../src/main/import-walk'

let root: string
let source: string

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-import-walk-'))
  source = path.join(root, 'source')
  fs.mkdirSync(source)
})

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

const write = (relPath: string, text = 'x'): void => {
  fs.mkdirSync(path.dirname(path.join(root, relPath)), { recursive: true })
  fs.writeFileSync(path.join(root, relPath), text)
}
const isNote = (name: string): boolean => name.endsWith('.md')
const found = async (dir = source): Promise<string[]> =>
  (await walk(dir, isNote)).map((file) => path.relative(source, file)).sort()

describe('an import’s walk (decision 342)', () => {
  it('finds the files it is asked for in every folder, and passes over a hidden one', async () => {
    write('source/Own.md')
    write('source/Deep/Inner.md')
    write('source/Deep/picture.png')
    write('source/.obsidian/workspace.md')
    expect(await found()).toEqual(['Deep/Inner.md', 'Own.md'])
  })

  it('finds nothing in a folder that is not there', async () => {
    expect(await found(path.join(root, 'gone'))).toEqual([])
  })
})

describe('an import’s walk over symbolic links (third audit, import 18)', () => {
  it('follows a linked folder and a linked note, as Obsidian reads them, by the names the links have', async () => {
    write('source/Own.md')
    write('shared-src/Shared note.md')
    write('outside/Linked file.md')
    fs.symlinkSync(path.join(root, 'shared-src'), path.join(source, 'Shared'), 'dir')
    fs.symlinkSync(path.join(root, 'outside', 'Linked file.md'), path.join(source, 'Linked file.md'))
    expect(await found()).toEqual(['Linked file.md', 'Own.md', 'Shared/Shared note.md'])
  })

  it('reads a folder once, though a link leads back to it or a second link to it', async () => {
    write('source/Own.md')
    write('source/Deep/Inner.md')
    fs.symlinkSync(source, path.join(source, 'Deep', 'Back up'), 'dir')
    fs.symlinkSync(path.join(source, 'Deep'), path.join(source, 'Again'), 'dir')
    const files = await found()
    expect(files.filter((file) => file.endsWith('Own.md'))).toEqual(['Own.md'])
    expect(files.filter((file) => file.endsWith('Inner.md'))).toHaveLength(1)
  })

  it('passes over a link that leads nowhere', async () => {
    write('source/Own.md')
    fs.symlinkSync(path.join(root, 'missing.md'), path.join(source, 'Broken.md'))
    expect(await found()).toEqual(['Own.md'])
  })
})
