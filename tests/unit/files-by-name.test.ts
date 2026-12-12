/**
 * A bare name in an embed is found anywhere in the vault, the attachments folder looked at first (PROGRESS.md
 * decision 370, answering the open question). Stone looked for `![[pic.png]]` in its attachments folder alone, so in
 * a vault made in Obsidian, which keeps pictures at the root or beside their notes, most read "Missing". Tried
 * against a temporary folder.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import fc from 'fast-check'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { FilesByName, pickNamed } from '../../src/main/vault/files-by-name'

describe('the file a bare name stands for (decision 370)', () => {
  it('is the one in the attachments folder, or else the one nearest the root, then the first by path', () => {
    expect(pickNamed(['Deep/a/pic.png', 'Attachments/pic.png', 'pic.png'], 'Attachments')).toBe('Attachments/pic.png')
    expect(pickNamed(['Deep/a/pic.png', 'Pics/pic.png', 'Art/pic.png'], 'Attachments')).toBe('Art/pic.png')
    expect(pickNamed(['Deep/a/pic.png', 'pic.png'], 'Attachments')).toBe('pic.png')
  })

  it('is none when no file has the name', () => {
    expect(pickNamed([], 'Attachments')).toBeNull()
  })
})

describe('the file a bare name stands for, for any paths (decision 370)', () => {
  const part = fc.constantFrom('A', 'b', 'Attachments', 'z')
  const paths = fc.uniqueArray(fc.array(part, { maxLength: 3 }).map((folders) => [...folders, 'pic.png'].join('/')), {
    minLength: 1,
    maxLength: 6
  })

  it('is one of them, and none nearer the root unless it is in the attachments folder', () => {
    fc.assert(
      fc.property(paths, (found) => {
        const picked = pickNamed(found, 'Attachments')!
        const depth = (file: string): number => file.split('/').length
        expect(found).toContain(picked)
        if (found.includes('Attachments/pic.png')) expect(picked).toBe('Attachments/pic.png')
        else expect(found.every((file) => depth(file) >= depth(picked))).toBe(true)
      })
    )
  })
})

describe('looking up a vault file by its name (decision 370)', () => {
  let root: string
  const write = (relPath: string): void => {
    fs.mkdirSync(path.dirname(path.join(root, relPath)), { recursive: true })
    fs.writeFileSync(path.join(root, relPath), 'x')
  }

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-files-by-name-'))
    for (const file of ['Attachments/a.png', 'Pics/b.png', 'Deep/x/b.png', '.obsidian/c.png', 'Notes/c.md']) write(file)
  })

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true })
  })

  it('finds it in any folder, whatever its case, and not in a folder Stone passes over', async () => {
    const files = new FilesByName()
    expect(await files.find(root, 'B.PNG', 'Attachments')).toBe('Pics/b.png')
    expect(await files.find(root, 'a.png', 'Attachments')).toBe('Attachments/a.png')
    expect(await files.find(root, 'c.png', 'Attachments')).toBeNull()
  })

  it('reads the folder again once told its files have changed', async () => {
    const files = new FilesByName()
    expect(await files.find(root, 'new.png', 'Attachments')).toBeNull()
    write('Later/new.png')
    expect(await files.find(root, 'new.png', 'Attachments')).toBeNull()
    files.forget()
    expect(await files.find(root, 'new.png', 'Attachments')).toBe('Later/new.png')
  })

  it('reads a vault of its own afresh', async () => {
    const files = new FilesByName()
    expect(await files.find(root, 'b.png', 'Attachments')).toBe('Pics/b.png')
    const other = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-files-by-name-'))
    fs.writeFileSync(path.join(other, 'b.png'), 'x')
    expect(await files.find(other, 'b.png', 'Attachments')).toBe('b.png')
    fs.rmSync(other, { recursive: true, force: true })
  })
})
