import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { listVaultFiles, readTextFile, writeTextFile } from '../../src/main/text-files'

let vault: string
let outside: string

beforeEach(async () => {
  vault = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'stone-text-')))
  outside = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'stone-outside-')))
})

afterEach(async () => {
  await fs.rm(vault, { recursive: true, force: true })
  await fs.rm(outside, { recursive: true, force: true })
})

async function put(rel: string, text = ''): Promise<void> {
  await fs.mkdir(path.dirname(path.join(vault, rel)), { recursive: true })
  await fs.writeFile(path.join(vault, rel), text)
}

describe('listVaultFiles', () => {
  it('lists the code and data files in the vault, sorted, and no notes', async () => {
    await put('b.py')
    await put('Data/a.csv')
    await put('Note.md')
    expect(await listVaultFiles(vault)).toEqual(['b.py', 'Data/a.csv'])
  })

  // Go to file found neither, so they opened only by a link or a card (decision 669).
  it('lists the pictures, films, sounds and PDFs Stone shows, and no program or other file', async () => {
    await put('Docs/spec.pdf')
    await put('Docs/pic.png')
    await put('talk.mp3')
    await put('setup.exe')
    await put('notes.docx')
    expect(await listVaultFiles(vault)).toEqual(['Docs/pic.png', 'Docs/spec.pdf', 'talk.mp3'])
  })

  it('skips hidden folders and installed dependencies', async () => {
    await put('.venv/lib/x.py')
    await put('node_modules/pkg/index.js')
    await put('.stone/settings.json')
    await put('src/main.ts')
    expect(await listVaultFiles(vault)).toEqual(['src/main.ts'])
  })

  it('stops at the limit it is given', async () => {
    for (const name of ['a', 'b', 'c']) await put(`${name}.txt`)
    expect(await listVaultFiles(vault, 2)).toHaveLength(2)
  })
})

describe('readTextFile and writeTextFile', () => {
  it('read and write a file in the vault', async () => {
    await put('x.json', '{}')
    const file = path.join(vault, 'x.json')
    expect(await readTextFile(file, vault, [])).toBe('{}')
    await writeTextFile(file, '{"a": 1}', vault, [])
    expect(await fs.readFile(file, 'utf8')).toBe('{"a": 1}')
  })

  it('read a file written with CRLF with plain line breaks, and write it back with CRLF', async () => {
    await put('code/win.py', 'a = 1\r\nb = 2\r\n')
    const file = path.join(vault, 'code/win.py')
    expect(await readTextFile(file, vault, [])).toBe('a = 1\nb = 2\n')
    await writeTextFile(file, 'a = 1\nb = 3\n', vault, [])
    expect(await fs.readFile(file, 'utf8')).toBe('a = 1\r\nb = 3\r\n')
  })

  it('read a file that starts with a byte-order mark without it, and write the mark back (decision 284)', async () => {
    await put('code/notepad.py', '\uFEFFa = 1\r\n')
    const file = path.join(vault, 'code/notepad.py')
    expect(await readTextFile(file, vault, [])).toBe('a = 1\n')
    await writeTextFile(file, 'a = 2\n', vault, [])
    expect(await fs.readFile(file, 'utf8')).toBe('\uFEFFa = 2\r\n')
  })

  it('write a file written with LF with LF', async () => {
    await put('code/unix.py', 'a = 1\n')
    const file = path.join(vault, 'code/unix.py')
    await writeTextFile(file, 'a = 1\nb = 2\n', vault, [])
    expect(await fs.readFile(file, 'utf8')).toBe('a = 1\nb = 2\n')
  })

  it('read and write a settings file outside the vault when it is one of those allowed', async () => {
    const settings = path.join(outside, 'settings.json')
    await fs.writeFile(settings, '{}')
    await writeTextFile(settings, '{"theme": "dark"}', vault, [settings])
    expect(await readTextFile(settings, vault, [settings])).toBe('{"theme": "dark"}')
  })

  it('refuse any other file outside the vault, including by a path that climbs out of it', async () => {
    const secret = path.join(outside, 'secret.txt')
    await fs.writeFile(secret, 'private')
    await expect(readTextFile(secret, vault, [])).rejects.toThrow(/outside the vault/)
    await expect(readTextFile(path.join(vault, '..', path.basename(outside), 'secret.txt'), vault, [])).rejects.toThrow(/outside the vault/)
    await expect(writeTextFile(secret, 'x', vault, [])).rejects.toThrow(/outside the vault/)
    expect(await fs.readFile(secret, 'utf8')).toBe('private')
  })

  it('refuse notes and files that are not text, which have their own way in', async () => {
    await put('Note.md', '# hi')
    await expect(writeTextFile(path.join(vault, 'Note.md'), 'x', vault, [])).rejects.toThrow(/not a text file/)
    await expect(readTextFile(path.join(vault, 'picture.png'), vault, [])).rejects.toThrow(/not a text file/)
  })

  it('refuse a link inside the vault that leads out of it', async () => {
    const secret = path.join(outside, 'secret.txt')
    await fs.writeFile(secret, 'private')
    await fs.symlink(secret, path.join(vault, 'link.txt'))
    await expect(readTextFile(path.join(vault, 'link.txt'), vault, [])).rejects.toThrow(/outside the vault/)
  })

  it('refuse everything when no vault is open', async () => {
    await expect(readTextFile(path.join(vault, 'x.txt'), null, [])).rejects.toThrow(/outside the vault/)
  })
})
