import fc from 'fast-check'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  deletedAtOf, emptyTrash, folderContents, listTrash, previewTrashed, restoreFromTrash, trashEntryName, trashFolder,
  trashNote, trashStamp
} from '../../src/main/vault/trash'

let vault: string

beforeEach(() => {
  vault = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-trash-'))
})

afterEach(() => {
  fs.rmSync(vault, { recursive: true, force: true })
})

function write(files: Record<string, string>): void {
  for (const [rel, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(vault, rel)), { recursive: true })
    fs.writeFileSync(path.join(vault, rel), content)
  }
}

/** Every file in the vault outside the trash, with its text. */
function contents(): Record<string, string> {
  const out: Record<string, string> = {}
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === '.trash') continue
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else out[path.relative(vault, full).split(path.sep).join('/')] = fs.readFileSync(full, 'utf8')
    }
  }
  walk(vault)
  return out
}

const NOON = new Date('2026-11-30T12:00:00.000Z')

describe('trashStamp and deletedAtOf', () => {
  it('stamps a name with the time of deletion, in a form a filename can hold', () => {
    expect(trashStamp(NOON)).toBe('2026-11-30T12-00-00')
  })

  it('reads the time of deletion back from the name, whatever the note was last edited', () => {
    expect(deletedAtOf('Old 2026-11-30T12-00-00.md')).toBe(NOON.getTime())
    expect(deletedAtOf('Archive 2026-11-30T12-00-00 3')).toBe(NOON.getTime())
  })

  it('has no time for a name without a stamp', () => {
    expect(deletedAtOf('stray.md')).toBeNull()
  })
})

describe('trashEntryName', () => {
  it('names an entry after what it was, stamped', () => {
    expect(trashEntryName('Old', '2026-11-30T12-00-00', '.md', () => false)).toBe('Old 2026-11-30T12-00-00.md')
    expect(trashEntryName('Archive', '2026-11-30T12-00-00', '', () => false)).toBe('Archive 2026-11-30T12-00-00')
  })

  it('numbers a second entry of the same name in the same second, instead of overwriting the first', () => {
    const taken = new Set(['Old 2026-11-30T12-00-00.md', 'Old 2026-11-30T12-00-00 2.md'])
    expect(trashEntryName('Old', '2026-11-30T12-00-00', '.md', (name) => taken.has(name))).toBe('Old 2026-11-30T12-00-00 3.md')
  })
})

describe('trashing and restoring a note', () => {
  it('moves it into the trash, lists it as a note, and puts it back where it was', async () => {
    write({ 'Projects/Site.md': '# Site\n' })
    const trashed = await trashNote(vault, path.join(vault, 'Projects/Site.md'), NOON)
    expect(trashed).toBe('.trash/Site 2026-11-30T12-00-00.md')
    expect(contents()).toEqual({})
    expect(await listTrash(vault)).toEqual([
      { relPath: trashed, title: 'Site', kind: 'note', notes: 1, files: 0, deletedAt: NOON.getTime(), size: 7,
        from: 'Projects' }
    ])
    expect(await restoreFromTrash(vault, trashed, 'Inbox')).toBe('Projects/Site.md')
    expect(contents()).toEqual({ 'Projects/Site.md': '# Site\n' })
    expect(await listTrash(vault)).toEqual([])
  })

  it('keeps both of two same-named notes trashed in the same second', async () => {
    write({ 'A/Old.md': 'from A', 'B/Old.md': 'from B' })
    await trashNote(vault, path.join(vault, 'A/Old.md'), NOON)
    await trashNote(vault, path.join(vault, 'B/Old.md'), NOON)
    const listed = await listTrash(vault)
    expect(listed.map((e) => e.title)).toEqual(['Old', 'Old'])
    for (const entry of listed) await restoreFromTrash(vault, entry.relPath, 'Inbox')
    expect(contents()).toEqual({ 'A/Old.md': 'from A', 'B/Old.md': 'from B' })
  })

  it('restores beside a note that took its place, rather than over it', async () => {
    write({ 'Site.md': 'old' })
    const trashed = await trashNote(vault, path.join(vault, 'Site.md'), NOON)
    write({ 'Site.md': 'new' })
    expect(await restoreFromTrash(vault, trashed, 'Inbox')).toBe('Site 2.md')
    expect(contents()).toEqual({ 'Site.md': 'new', 'Site 2.md': 'old' })
  })

  it('restores into the fallback folder when the trash has no record of the origin', async () => {
    write({ '.trash/Lost 2026-11-30T12-00-00.md': 'lost' })
    expect(await restoreFromTrash(vault, '.trash/Lost 2026-11-30T12-00-00.md', 'Inbox')).toBe('Inbox/Lost.md')
  })

  it('refuses a path that leads out of the vault', async () => {
    await expect(restoreFromTrash(vault, '../outside.md', 'Inbox')).rejects.toThrow(/outside the vault/)
  })
})

describe('trashing and restoring a folder', () => {
  it('moves the whole folder, lists it as a folder with its notes counted, and restores it whole', async () => {
    write({ 'Archive/Old.md': 'old', 'Archive/2025/Plan.md': 'plan', 'Archive/image.png': 'png', 'Keep.md': 'keep' })
    const trashed = await trashFolder(vault, 'Archive', NOON)
    expect(trashed).toBe('.trash/Archive 2026-11-30T12-00-00')
    expect(contents()).toEqual({ 'Keep.md': 'keep' })
    expect(await listTrash(vault)).toEqual([
      { relPath: trashed, title: 'Archive', kind: 'folder', notes: 2, files: 1, deletedAt: NOON.getTime(), size: 10,
        from: '' }
    ])
    expect(await restoreFromTrash(vault, trashed, 'Inbox')).toBe('Archive')
    expect(contents()).toEqual({ 'Archive/Old.md': 'old', 'Archive/2025/Plan.md': 'plan', 'Archive/image.png': 'png', 'Keep.md': 'keep' })
    expect(await listTrash(vault)).toEqual([])
  })

  it('restores a nested folder into its parent', async () => {
    write({ 'Work/2025/Plan.md': 'plan' })
    const trashed = await trashFolder(vault, 'Work/2025', NOON)
    expect(await restoreFromTrash(vault, trashed, 'Inbox')).toBe('Work/2025')
  })

  it('restores beside a folder that took its place', async () => {
    write({ 'Archive/Old.md': 'old' })
    const trashed = await trashFolder(vault, 'Archive', NOON)
    write({ 'Archive/New.md': 'new' })
    expect(await restoreFromTrash(vault, trashed, 'Inbox')).toBe('Archive 2')
    expect(contents()).toEqual({ 'Archive/New.md': 'new', 'Archive 2/Old.md': 'old' })
  })

  it('refuses to trash the vault itself, or a folder outside it', async () => {
    await expect(trashFolder(vault, '', NOON)).rejects.toThrow('The vault root cannot be deleted.')
    await expect(trashFolder(vault, '..', NOON)).rejects.toThrow(/outside the vault/)
  })
})

describe('emptyTrash, when an item cannot be removed', () => {
  it('removes the rest, and counts only what went', async () => {
    write({ 'a.md': 'a', 'Locked/Inner/x.md': 'x' })
    await trashNote(vault, path.join(vault, 'a.md'), NOON)
    const folder = await trashFolder(vault, 'Locked', NOON)
    const inner = path.join(vault, folder, 'Inner')
    fs.chmodSync(inner, 0o500)
    try {
      expect(await emptyTrash(vault)).toBe(1)
      expect((await listTrash(vault)).map((e) => e.title)).toEqual(['Locked'])
    } finally {
      fs.chmodSync(inner, 0o700)
    }
  })
})

describe('listTrash and emptyTrash', () => {
  it('lists nothing when there is no trash yet', async () => {
    expect(await listTrash(vault)).toEqual([])
    expect(await emptyTrash(vault)).toBe(0)
  })

  it('lists newest first, and ignores stray files that are not notes', async () => {
    write({ 'a.md': 'a', 'b.md': 'b', '.trash/notes.txt': 'x' })
    await trashNote(vault, path.join(vault, 'a.md'), NOON)
    await trashNote(vault, path.join(vault, 'b.md'), new Date(NOON.getTime() + 60_000))
    expect((await listTrash(vault)).map((e) => e.title)).toEqual(['b', 'a'])
  })

  it('dates an entry without a stamp by its file time', async () => {
    write({ '.trash/Unstamped.md': 'u' })
    const [entry] = await listTrash(vault)
    expect(entry.title).toBe('Unstamped')
    expect(entry.deletedAt).toBe(fs.statSync(path.join(vault, '.trash/Unstamped.md')).mtimeMs)
  })

  it('empties notes and folders alike, with their records, and counts the items', async () => {
    write({ 'a.md': 'a', 'F/x.md': 'x', 'F/y.md': 'y' })
    await trashNote(vault, path.join(vault, 'a.md'), NOON)
    await trashFolder(vault, 'F', NOON)
    expect(await emptyTrash(vault)).toBe(2)
    expect(fs.readdirSync(path.join(vault, '.trash'))).toEqual([])
  })
})

const name = fc.constantFrom('Old', 'Plan', 'Site', 'Notes')
const folder = fc.constantFrom('', 'A', 'B', 'A/C')

describe('the trash, for any notes and folders deleted in any order', () => {
  it('gives back exactly what was deleted once everything is restored', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uniqueArray(fc.tuple(folder, name), { minLength: 1, maxLength: 6, selector: ([f, n]) => `${f}/${n}` }),
        fc.array(fc.boolean(), { minLength: 6, maxLength: 6 }),
        fc.integer({ min: 0, max: 3 }),
        async (notes, trashWholeFolders, secondsApart) => {
          fs.rmSync(vault, { recursive: true, force: true })
          fs.mkdirSync(vault)
          const files = Object.fromEntries(notes.map(([f, n], i) => [[f, `${n}.md`].filter(Boolean).join('/'), `note ${i}`]))
          write(files)
          const before = contents()

          let clock = NOON.getTime()
          const tick = () => new Date((clock += secondsApart * 1000))
          for (const [i, [f]] of notes.entries()) {
            const rel = Object.keys(files)[i]
            if (!fs.existsSync(path.join(vault, rel))) continue
            if (trashWholeFolders[i] && f !== '') await trashFolder(vault, f.split('/')[0], tick())
            else await trashNote(vault, path.join(vault, rel), tick())
          }
          expect(Object.keys(contents())).toEqual([])

          // Folders first, oldest first, so each note finds its folder where it left it.
          const listed = (await listTrash(vault)).sort((a, b) => (a.kind === b.kind ? a.deletedAt - b.deletedAt : a.kind === 'folder' ? -1 : 1))
          for (const entry of listed) await restoreFromTrash(vault, entry.relPath, 'Inbox')
          expect(contents()).toEqual(before)
          expect(await listTrash(vault)).toEqual([])
        }
      ),
      { numRuns: 60 }
    )
  })
})

describe('previewTrashed', () => {
  it('gives a trashed note’s text', async () => {
    write({ 'Plan.md': '# Plan\n\nShip it.\n' })
    await trashNote(vault, path.join(vault, 'Plan.md'))
    const [entry] = await listTrash(vault)
    expect(await previewTrashed(vault, entry.relPath)).toEqual({ kind: 'note', text: '# Plan\n\nShip it.\n' })
  })

  it('gives the files a trashed folder holds, pictures too, by path inside it (third audit, canvas-views 11)',
    async () => {
      write({ 'Box/One.md': '1', 'Box/Deep/Two.md': '2', 'Box/picture.png': 'x', 'Box/.DS_Store': '' })
      await trashFolder(vault, 'Box')
      const [entry] = await listTrash(vault)
      expect(await previewTrashed(vault, entry.relPath)).toEqual({
        kind: 'folder',
        files: ['Deep/Two.md', 'One.md', 'picture.png']
      })
    })

  it('cuts a very long note short', async () => {
    write({ 'Long.md': 'x'.repeat(50_000) })
    await trashNote(vault, path.join(vault, 'Long.md'))
    const [entry] = await listTrash(vault)
    const preview = await previewTrashed(vault, entry.relPath)
    expect(preview.kind === 'note' && preview.text.length).toBe(20_000)
  })

  it('reads only what is in the trash', async () => {
    write({ 'Private.md': 'secret' })
    await expect(previewTrashed(vault, 'Private.md')).rejects.toThrow(/trash/)
    await expect(previewTrashed(vault, '.trash/../Private.md')).rejects.toThrow(/trash/)
  })
})

describe('what a folder holds, before it is trashed (third audit, canvas-views 11)', () => {
  it('counts its notes and its other files at any depth, boards, pictures and PDFs, but not hidden ones', async () => {
    write({
      'Boards/Main.canvas': '{}',
      'Boards/Old/Plan.md': 'plan',
      'Boards/scan.pdf': 'pdf',
      'Boards/.DS_Store': '',
      'Boards/.hidden/inner.md': 'x'
    })
    expect(await folderContents(vault, 'Boards')).toEqual({ notes: 1, files: 2 })
  })

  it('lists a trashed folder of boards with what it holds', async () => {
    write({ 'Boards/Main.canvas': '{"nodes":[]}' })
    await trashFolder(vault, 'Boards', NOON)
    const [entry] = await listTrash(vault)
    expect([entry.notes, entry.files]).toEqual([0, 1])
  })

  it('refuses a folder outside the vault', async () => {
    await expect(folderContents(vault, '../elsewhere')).rejects.toThrow()
  })
})
