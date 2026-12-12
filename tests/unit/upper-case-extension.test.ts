/**
 * A note whose extension is written in capitals, `README.MD` as many repositories have it, is named, linked, renamed
 * and restored as any other (PROGRESS.md decision 293). The vault lists it as a note, but several readers took the
 * name off with `.md` in lower case alone: the note was titled "README.MD", a link written `[r](README.MD)` was no
 * link, renaming the note left every link to it on the old name, and the trash gave it back as `README.MD.md`.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import fc from 'fast-check'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parseNote } from '../../src/main/vault/parse'
import { Vault } from '../../src/main/vault/store'
import { listTrash, restoreFromTrash, trashNote } from '../../src/main/vault/trash'
import { noteStem } from '../../src/shared/file-names'

const stat = { mtimeMs: 0, birthtimeMs: 0, size: 0 }
const meta = (relPath: string, content: string) => parseNote(relPath, `/v/${relPath}`, content, stat).meta

let root = ''
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-upper-md-'))
})
afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

describe('a note named with .MD (decision 293)', () => {
  it('has its name without the extension, whatever its case', () => {
    expect(noteStem('README.MD')).toBe('README')
    expect(noteStem('Plan.Md')).toBe('Plan')
    expect(noteStem('Work/Plan.md')).toBe('Work/Plan')
    expect(noteStem('notes.md.md')).toBe('notes.md')
    expect(noteStem('Plan.markdown')).toBe('Plan.markdown')
  })

  it('is titled by that name, and a link to it by path is a link', () => {
    expect(meta('README.MD', 'Intro.\n').title).toBe('README')
    expect(meta('Links.md', '[r](README.MD) and [g](Docs/Guide.Md)').links).toEqual(['README', 'Docs/Guide'])
  })

  it('takes the links to it along when it is renamed', async () => {
    fs.writeFileSync(path.join(root, 'README.MD'), 'Intro.\n')
    fs.writeFileSync(path.join(root, 'Links.md'), 'See [[README]] and [r](README.MD).\n')
    const vault = new Vault()
    await vault.open(root)
    expect(await vault.renameNote('README.MD', 'Guide')).toEqual({ relPath: 'Guide.md' })
    expect(fs.readFileSync(path.join(root, 'Links.md'), 'utf8')).toBe('See [[Guide]] and [r](Guide.md).\n')
    await vault.close()
  })

  it('goes into the trash by its name and comes back under its own', async () => {
    fs.writeFileSync(path.join(root, 'README.MD'), 'Intro.\n')
    const trashed = await trashNote(root, path.join(root, 'README.MD'), new Date('2026-12-12T12:00:00Z'))
    expect(trashed).toBe('.trash/README 2026-12-12T12-00-00.md')
    expect((await listTrash(root)).map((item) => item.title)).toEqual(['README'])
    expect(await restoreFromTrash(root, trashed, 'Inbox')).toBe('README.MD')
    expect(fs.readFileSync(path.join(root, 'README.MD'), 'utf8')).toBe('Intro.\n')
  })
})

describe('a note named with .md in any case, for any name (decision 293)', () => {
  const name = fc.stringMatching(/^[A-Za-z0-9][A-Za-z0-9 .-]{0,12}$/)
  const extension = fc.constantFrom('.md', '.MD', '.Md', '.mD')

  it('has the name it was given', () => {
    fc.assert(fc.property(name, extension, (written, ext) => noteStem(`${written}${ext}`) === written))
  })
})
