/**
 * A link to a picture or another file follows it when its folder is renamed or moved (PROGRESS.md decision 441).
 * Stone finds such a file by its path from the vault's root, `Pics/cat.png` or `/Pics/cat.png`, and a rename or a
 * move rewrote links to notes only, so renaming the folder `Pics` left every picture a note showed by path missing.
 * A name alone, `![[cat.png]]`, is found anywhere in the vault and needs no rewriting.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { rewriteLinks, type RewriteContext } from '../../src/shared/link-rewrite'

const NOTES = ['Index.md', 'Pics/Inside.md']

/** Notes by path or name, as the vault's index finds them; files other than notes are not in it. */
const resolveNote = (name: string): string | null =>
  NOTES.find((note) => note.replace(/\.md$/, '') === name || note.endsWith(`/${name}.md`)) ?? null

/** The files other than notes in the vault before the moves. */
const FILES = [
  'Pics/cat.png',
  'Pics/Scan 1.pdf',
  'Pics/Invoice #42.pdf',
  'Pics/100% done.png',
  'Attachments/pic.png',
  'Projects/Deep/img/beside.png',
  'Notes/img/t.png'
]

function ctx(moves: Record<string, string>, source = 'Index.md', after = moves[source] ?? source): RewriteContext {
  const fileExists = (relPath: string): boolean => FILES.includes(relPath) || relPath in moves
  return { source: { before: source, after }, moves: new Map(Object.entries(moves)), resolve: resolveNote, fileExists }
}

const folderRenamed = ctx({
  'Pics/Inside.md': 'Media/Inside.md',
  'Pics/cat.png': 'Media/cat.png',
  'Pics/Scan 1.pdf': 'Media/Scan 1.pdf',
  'Pics/Invoice #42.pdf': 'Media/Invoice #42.pdf',
  'Pics/100% done.png': 'Media/100% done.png'
})

describe('rewriteLinks, when a folder holding pictures and files is renamed (decision 441)', () => {
  it('points an embed by path at the new folder, keeping its size, caption and page', () => {
    const text = '![[Pics/cat.png]] ![[Pics/cat.png|200]] ![[Pics/Scan 1.pdf#page=3|A scan]]'
    expect(rewriteLinks(text, folderRenamed)).toBe(
      '![[Media/cat.png]] ![[Media/cat.png|200]] ![[Media/Scan 1.pdf#page=3|A scan]]'
    )
  })

  it('points a link by path at the new folder', () => {
    expect(rewriteLinks('Read [[Pics/Scan 1.pdf]].', folderRenamed)).toBe('Read [[Media/Scan 1.pdf]].')
  })

  it('points a markdown picture at the new folder, from the root as written, with the space escaped', () => {
    const text = '![a cat](Pics/cat.png) ![s](/Pics/Scan%201.pdf "Scan") [s](/Pics/Scan%201.pdf#page=2)'
    expect(rewriteLinks(text, folderRenamed)).toBe(
      '![a cat](Media/cat.png) ![s](/Media/Scan%201.pdf "Scan") [s](/Media/Scan%201.pdf#page=2)'
    )
  })

  it('keeps a # or a % in a file’s name escaped, as a pasted file’s link has it, so it stays in the path', () => {
    const text = '[i](/Pics/Invoice%20%2342.pdf) ![d](/Pics/100%25%20done.png) ![d](</Pics/100%25 done.png>)'
    expect(rewriteLinks(text, folderRenamed)).toBe(
      '[i](/Media/Invoice%20%2342.pdf) ![d](/Media/100%25%20done.png) ![d](</Media/100%25 done.png>)'
    )
  })

  it('points a markdown picture in angle brackets at the new folder, its space as written', () => {
    expect(rewriteLinks('![s](</Pics/Scan 1.pdf>)', folderRenamed)).toBe('![s](</Media/Scan 1.pdf>)')
  })

  it('points the pictures a note in the folder shows at the folder’s new name', () => {
    const fromInside = ctx(Object.fromEntries(folderRenamed.moves), 'Pics/Inside.md')
    const text = '![[Pics/cat.png]] ![c](/Pics/cat.png)'
    expect(rewriteLinks(text, fromInside)).toBe('![[Media/cat.png]] ![c](/Media/cat.png)')
  })

  it('leaves a picture named alone, which is found wherever it is', () => {
    const text = '![[cat.png]] ![[cat.png|200]] ![c](cat.png)'
    expect(rewriteLinks(text, folderRenamed)).toBe(text)
  })

  it('leaves a picture in the folder that did not move, and one by a path that names no file', () => {
    const text = '![[Pics/dog.png]] ![d](/Pics/dog.png) ![x](Other/cat.png) ![e]() [h](#top)'
    expect(rewriteLinks(text, folderRenamed)).toBe(text)
  })
})

describe('rewriteLinks, for any folder renamed around a picture (decision 441)', () => {
  const segment = fc.stringMatching(/^[A-Za-z0-9][A-Za-z0-9 _-]{0,8}$/).map((text) => text.trim()).filter(Boolean)

  it('points every link to it by path at its new place, and leaves the one by name', () => {
    fc.assert(
      fc.property(segment, segment, segment, (from, to, name) => {
        fc.pre(from !== to)
        const before = `${from}/${name}.png`
        const after = `${to}/${name}.png`
        const moved = ctx({ [before]: after })
        const escape = (relPath: string): string => relPath.replace(/ /g, '%20')
        expect(rewriteLinks(`![[${before}|9]] ![p](/${escape(before)}) ![[${name}.png]]`, moved)).toBe(
          `![[${after}|9]] ![p](/${escape(after)}) ![[${name}.png]]`
        )
      })
    )
  })
})

describe('rewriteLinks, for a picture whose path is read from its note’s folder (third audit, files-search 3)', () => {
  it('follows the picture when its folder is renamed, from the note’s folder or the root as it was found', () => {
    const renamed = ctx({ 'Attachments/pic.png': 'Media/pic.png' }, 'Notes/Pic.md')
    expect(rewriteLinks('![p](../Attachments/pic.png) ![q](Attachments/pic.png)', renamed)).toBe(
      '![p](../Media/pic.png) ![q](Media/pic.png)'
    )
  })

  it('follows the note when it moves, for a picture found from its folder, and leaves one found from the root', () => {
    const moved = ctx({}, 'Projects/Deep/Rel.md', 'Notes/Rel.md')
    const text = '![p](../../Attachments/pic.png) ![b](img/beside.png) ![r](Attachments/pic.png) ![n](pic.png)'
    expect(rewriteLinks(text, moved)).toBe(
      '![p](../Attachments/pic.png) ![b](../Projects/Deep/img/beside.png) ![r](Attachments/pic.png) ![n](pic.png)'
    )
  })

  it('leaves a picture that moves with its note, keeping its ./', () => {
    const moves = { 'Notes/Trip.md': 'Journal/Trip.md', 'Notes/img/t.png': 'Journal/img/t.png' }
    const together = ctx(moves, 'Notes/Trip.md')
    expect(rewriteLinks('![t](./img/t.png) ![u](img/t.png)', together)).toBe('![t](./img/t.png) ![u](img/t.png)')
  })

  it('leaves a picture found from its note’s folder when neither it nor the note moved', () => {
    const elsewhere = ctx({ 'Attachments/pic.png': 'Media/pic.png' }, 'Projects/Deep/Rel.md')
    expect(rewriteLinks('![b](img/beside.png)', elsewhere)).toBe('![b](img/beside.png)')
  })

  it('keeps the ./ of a picture moved within the note’s folder, and drops it when it is now above', () => {
    const within = ctx({ 'Notes/img/t.png': 'Notes/pics/t.png' }, 'Notes/Trip.md')
    expect(rewriteLinks('![t](./img/t.png)', within)).toBe('![t](./pics/t.png)')
    const above = ctx({ 'Notes/img/t.png': 'Media/t.png' }, 'Notes/Trip.md')
    expect(rewriteLinks('![t](./img/t.png)', above)).toBe('![t](../Media/t.png)')
  })

  it('leaves a picture that is missing, wherever it was looked for', () => {
    const moved = ctx({}, 'Projects/Deep/Rel.md', 'Notes/Rel.md')
    expect(rewriteLinks('![m](../gone.png)', moved)).toBe('![m](../gone.png)')
  })
})

describe('rewriteLinks, for any picture linked from its note’s folder and moved (third audit, files-search 3)', () => {
  const segment = fc.stringMatching(/^[A-Za-z][A-Za-z0-9]{0,5}$/)
  const folder = fc.array(segment, { maxLength: 3 }).map((parts) => parts.join('/'))
  const join = (base: string, rel: string): string => {
    const parts = base ? base.split('/') : []
    for (const part of rel.split('/')) {
      if (part === '..') parts.pop()
      else parts.push(part)
    }
    return parts.join('/')
  }
  const relative = (from: string, to: string): string => {
    const a = from ? from.split('/') : []
    const b = to.split('/')
    let same = 0
    while (same < a.length && same < b.length - 1 && a[same] === b[same]) same++
    return [...a.slice(same).map(() => '..'), ...b.slice(same)].join('/')
  }

  it('is found again from the note’s folder at the picture’s new place', () => {
    fc.assert(
      fc.property(folder, folder, folder, (noteFolder, from, to) => {
        const picture = `${from ? `${from}/` : ''}pic.png`
        const moved = `${to ? `${to}/` : ''}pic.png`
        fc.pre(picture !== moved && !picture.startsWith(`${noteFolder}/`) && noteFolder !== from)
        const note = `${noteFolder ? `${noteFolder}/` : ''}N.md`
        const written = relative(noteFolder, picture)
        fc.pre(written.includes('/'))
        const result = rewriteLinks(`![p](${written})`, ctx({ [picture]: moved }, note))
        const now = /^!\[p\]\((.*)\)$/.exec(result)![1]
        expect(join(noteFolder, now)).toBe(moved)
      })
    )
  })
})
