import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { rewriteLinks, type RewriteContext } from '../../src/shared/link-rewrite'

/**
 * A vault's link rule, small enough to read: a full path wins, then a file name,
 * then a title. Case is ignored, as main's index ignores it.
 */
function resolverFor(paths: string[], titles: Record<string, string> = {}): (name: string) => string | null {
  return (name) => {
    const key = name.trim().toLowerCase()
    const byPath = paths.find((p) => p.replace(/\.md$/i, '').toLowerCase() === key)
    if (byPath) return byPath
    const byName = paths.find((p) => p.slice(p.lastIndexOf('/') + 1).replace(/\.md$/i, '').toLowerCase() === key)
    if (byName) return byName
    const byTitle = Object.entries(titles).find(([, title]) => title.toLowerCase() === key)
    return byTitle ? byTitle[0] : null
  }
}

const VAULT = ['Index.md', 'Work/Site.md', 'Work/Plan.md', 'Notes/Daily.md', 'My Notes/Ideas.md']

function ctx(moves: Record<string, string>, source = 'Index.md', sourceAfter = moves[source] ?? source): RewriteContext {
  // The vault holds notes only, so no file other than a note is found beside one.
  return {
    source: { before: source, after: sourceAfter },
    moves: new Map(Object.entries(moves)),
    resolve: resolverFor(VAULT, { 'Work/Site.md': 'The Site' }),
    fileExists: () => false
  }
}

describe('rewriteLinks, when a note is renamed', () => {
  const renamed = ctx({ 'Work/Site.md': 'Work/Site 2.md' })

  it('renames a link by name, keeping its heading, block and label', () => {
    expect(rewriteLinks('See [[Site]].', renamed)).toBe('See [[Site 2]].')
    expect(rewriteLinks('[[Site#Part|label]] and [[Site^abc]]', renamed)).toBe('[[Site 2#Part|label]] and [[Site 2^abc]]')
    expect(rewriteLinks('![[Site]]', renamed)).toBe('![[Site 2]]')
  })

  it('renames a link in a table, keeping the escaped pipe before its label (decision 262)', () => {
    expect(rewriteLinks('| [[Site\\|the site]] | [[Site#Part\\|part]] |', renamed)).toBe('| [[Site 2\\|the site]] | [[Site 2#Part\\|part]] |')
  })

  it('renames a link by path, with or without .md', () => {
    expect(rewriteLinks('[[Work/Site]] [[Work/Site#Part|label]] [[Work/Site.md]]', renamed)).toBe(
      '[[Work/Site 2]] [[Work/Site 2#Part|label]] [[Work/Site 2.md]]'
    )
  })

  it('renames a markdown link, writing the space as %20 and keeping the anchor', () => {
    expect(rewriteLinks('[t](Work/Site.md) [u](Work/Site.md#part)', renamed)).toBe('[t](Work/Site%202.md) [u](Work/Site%202.md#part)')
  })

  it('renames a markdown link by file name, from any folder', () => {
    expect(rewriteLinks('[t](Site.md) [u](Site.MD#part)', renamed)).toBe('[t](Site%202.md) [u](Site%202.MD#part)')
  })

  it('leaves a link by title or alias alone, since that name still finds the note', () => {
    expect(rewriteLinks('[[The Site]]', renamed)).toBe('[[The Site]]')
  })

  it('matches the name whatever its case', () => {
    expect(rewriteLinks('[[site]]', renamed)).toBe('[[Site 2]]')
  })
})

describe('rewriteLinks, when a note moves to another folder', () => {
  const moved = ctx({ 'Work/Site.md': 'Archive/Site.md' })

  it('leaves a link by name alone, since the name still finds it', () => {
    expect(rewriteLinks('[[Site]] and [t](Site.md)', moved)).toBe('[[Site]] and [t](Site.md)')
  })

  it('points a link by path at the new folder', () => {
    expect(rewriteLinks('[[Work/Site]] and [t](Work/Site.md)', moved)).toBe('[[Archive/Site]] and [t](Archive/Site.md)')
  })

  it('rewrites a relative link from another folder', () => {
    const fromNotes = ctx({ 'Work/Site.md': 'Archive/Site.md' }, 'Notes/Daily.md')
    expect(rewriteLinks('[x](../Work/Site.md)', fromNotes)).toBe('[x](../Archive/Site.md)')
  })

  it('keeps a link written from the vault root as one, from a note in a folder', () => {
    const fromNotes = ctx({ 'Work/Site.md': 'Archive/Site.md' }, 'Notes/Daily.md')
    expect(rewriteLinks('[x](Work/Site.md)', fromNotes)).toBe('[x](Archive/Site.md)')
  })

  it('keeps a leading ./ when the new place is still below the note', () => {
    const intoSub = ctx({ 'Work/Site.md': 'Work/Sub/Site.md' }, 'Work/Plan.md')
    expect(rewriteLinks('[x](./Site.md)', intoSub)).toBe('[x](./Sub/Site.md)')
  })

  it('decodes and re-encodes a path written with %20', () => {
    const moves = ctx({ 'My Notes/Ideas.md': 'My Notes/Old Ideas.md' })
    expect(rewriteLinks('[i](My%20Notes/Ideas.md)', moves)).toBe('[i](My%20Notes/Old%20Ideas.md)')
  })

  it('writes brackets in a new name so the link still ends where it should', () => {
    const moves = ctx({ 'Work/Site.md': 'Work/Site (old).md' })
    expect(rewriteLinks('[t](Work/Site.md)', moves)).toBe('[t](Work/Site%20%28old%29.md)')
  })
})

describe('rewriteLinks, for the note that moved', () => {
  it('fixes its own relative links, which now start from a different folder', () => {
    const deeper = ctx({ 'Work/Site.md': 'Archive/Deep/Site.md' }, 'Work/Site.md')
    expect(rewriteLinks('[p](Plan.md) [i](../Index.md)', deeper)).toBe('[p](../../Work/Plan.md) [i](../../Index.md)')
  })

  it('leaves its links by name and by vault path alone', () => {
    const deeper = ctx({ 'Work/Site.md': 'Archive/Deep/Site.md' }, 'Work/Site.md')
    expect(rewriteLinks('[[Plan]] [[Work/Plan]] [r](Notes/Daily.md)', deeper)).toBe('[[Plan]] [[Work/Plan]] [r](Notes/Daily.md)')
  })

  it('keeps links between notes that moved together', () => {
    const folder = ctx({ 'Work/Site.md': 'Archive/Work/Site.md', 'Work/Plan.md': 'Archive/Work/Plan.md' }, 'Work/Site.md')
    expect(rewriteLinks('[p](Plan.md) [[Work/Plan]]', folder)).toBe('[p](Plan.md) [[Archive/Work/Plan]]')
  })
})

describe('rewriteLinks, what it leaves alone', () => {
  const moved = ctx({ 'Work/Site.md': 'Archive/Site 2.md' })

  it('leaves links to notes that did not move', () => {
    expect(rewriteLinks('[[Plan]] [[Work/Plan]] [p](Work/Plan.md)', moved)).toBe('[[Plan]] [[Work/Plan]] [p](Work/Plan.md)')
  })

  it('leaves links that find no note', () => {
    expect(rewriteLinks('[[Nowhere]] [n](Nowhere.md) [x](../../Up.md) [y](./Missing.md)', moved)).toBe(
      '[[Nowhere]] [n](Nowhere.md) [x](../../Up.md) [y](./Missing.md)'
    )
  })

  it('leaves web links, absolute paths, other files and bare anchors', () => {
    const text = '[w](https://x.com/Work/Site.md) [a](/Work/Site.md) [img](Work/Site.png) [h](#Site)'
    expect(rewriteLinks(text, moved)).toBe(text)
  })

  it('leaves links inside code', () => {
    const text = '`[[Work/Site]]` and ``[t](Work/Site.md)``\n```\n[[Work/Site]]\n```\n~~~md\n[[Site]]\n~~~\n'
    expect(rewriteLinks(text, moved)).toBe(text)
  })

  it('leaves a link in a code span that holds a shorter run of ticks, as the index reads it (decision 244)', () => {
    const text = '`` [[Site]] ` `` and ``` a `` [t](Work/Site.md) ```'
    expect(rewriteLinks(text, moved)).toBe(text)
    expect(rewriteLinks('`` a ` `` then [[Site]]', moved)).toBe('`` a ` `` then [[Site 2]]')
  })

  it('rewrites again after a code block ends', () => {
    expect(rewriteLinks('```\n[[Site]]\n```\n[[Site]]', moved)).toBe('```\n[[Site]]\n```\n[[Site 2]]')
  })

  it('leaves a link whose %-escape is broken as it was written', () => {
    expect(rewriteLinks('[b](Work/Site%zz.md)', moved)).toBe('[b](Work/Site%zz.md)')
  })
})

// ---------------------------------------------------------------- for any vault

const SEGMENT = fc.constantFrom('A', 'B', 'Deep', 'My Folder')
const NAME = fc.constantFrom('one', 'two', 'Three', 'four four', 'five')

/** Notes with distinct file names, so a link by name means one note before and after. */
const vaultArb = fc
  .uniqueArray(NAME, { minLength: 2, maxLength: 5 })
  .chain((names) =>
    fc.tuple(...names.map((name) => fc.array(SEGMENT, { maxLength: 2 }).map((folders) => [...folders, `${name}.md`].join('/'))))
  )

type Style = 'name' | 'path' | 'md-vault' | 'md-relative'

function relativeFrom(folder: string, target: string): string {
  const from = folder ? folder.split('/') : []
  const to = target.split('/')
  let common = 0
  while (common < from.length && common < to.length - 1 && from[common] === to[common]) common++
  return [...Array(from.length - common).fill('..'), ...to.slice(common)].join('/')
}

const folderOf = (p: string): string => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '')
const stem = (p: string): string => p.replace(/\.md$/, '')
const encode = (p: string): string => p.replace(/ /g, '%20')

function linkTo(style: Style, target: string, source: string): string {
  if (style === 'name') return `[[${stem(target.slice(target.lastIndexOf('/') + 1))}]]`
  if (style === 'path') return `[[${stem(target)}]]`
  if (style === 'md-vault') return `[l](${encode(target)})`
  return `[l](${encode(relativeFrom(folderOf(source), target))})`
}

/** Which note a link written in `source` finds, by the same rule the app follows. */
function followLink(link: string, source: string, paths: string[]): string | null {
  const resolve = resolverFor(paths)
  const wiki = /^\[\[(.*)\]\]$/.exec(link)
  if (wiki) return resolve(wiki[1])
  const target = decodeURIComponent(/\]\((.*)\)$/.exec(link)![1])
  const parts = folderOf(source) ? folderOf(source).split('/') : []
  for (const segment of target.split('/')) {
    if (segment === '..') parts.pop()
    else parts.push(segment)
  }
  const relative = parts.join('/')
  if (paths.includes(relative)) return relative
  return resolve(stem(target))
}

describe('rewriteLinks, for any vault, move and link', () => {
  it('keeps every link pointing at the note it pointed at before the move', () => {
    fc.assert(
      fc.property(
        vaultArb,
        fc.nat(),
        fc.nat(),
        fc.array(SEGMENT, { maxLength: 2 }),
        fc.option(fc.constantFrom('renamed', 'six'), { nil: null }),
        fc.array(fc.tuple(fc.nat(), fc.constantFrom<Style>('name', 'path', 'md-vault', 'md-relative')), { minLength: 1, maxLength: 6 }),
        (paths, sourceAt, movedAt, toFolders, newName, links) => {
          const source = paths[sourceAt % paths.length]
          const moved = paths[movedAt % paths.length]
          const name = newName ?? moved.slice(moved.lastIndexOf('/') + 1).replace(/\.md$/, '')
          const destination = [...toFolders, `${name}.md`].join('/')
          fc.pre(!paths.some((p) => p !== moved && p.toLowerCase() === destination.toLowerCase()))
          fc.pre(!paths.some((p) => p !== moved && p.slice(p.lastIndexOf('/') + 1).toLowerCase() === `${name}.md`.toLowerCase()))

          const written = links.map(([at, style]) => linkTo(style, paths[at % paths.length], source))
          const moves = new Map([[moved, destination]])
          const after = paths.map((p) => moves.get(p) ?? p)
          const sourceAfter = moves.get(source) ?? source
          const rewritten = rewriteLinks(written.join(' · '), {
            source: { before: source, after: sourceAfter },
            moves,
            resolve: resolverFor(paths),
            fileExists: () => false
          }).split(' · ')

          written.forEach((link, i) => {
            const before = followLink(link, source, paths)!
            expect(followLink(rewritten[i], sourceAfter, after)).toBe(moves.get(before) ?? before)
          })
        }
      )
    )
  })

  it('changes nothing when nothing moved', () => {
    fc.assert(
      fc.property(fc.string(), vaultArb, fc.nat(), (text, paths, at) => {
        const source = paths[at % paths.length]
        const still = { source: { before: source, after: source }, moves: new Map(), resolve: resolverFor(paths) }
        expect(rewriteLinks(text, { ...still, fileExists: () => false })).toBe(text)
      })
    )
  })

  it('changes nothing but the links themselves', () => {
    fc.assert(
      fc.property(fc.array(fc.stringMatching(/^[a-z ,.]{0,12}$/), { minLength: 1, maxLength: 5 }), (words) => {
        const text = words.join('[[Site]]')
        const out = rewriteLinks(text, ctx({ 'Work/Site.md': 'Work/Renamed.md' }))
        expect(out.split('[[Renamed]]')).toEqual(words)
      })
    )
  })
})

describe('rewriteLinks, for any line of code spans and links (decision 244)', () => {
  const moved = ctx({ 'Work/Site.md': 'Archive/Site 2.md' })
  const ticks = (n: number): string => '`'.repeat(n)
  const span = fc
    .tuple(fc.integer({ min: 1, max: 3 }), fc.integer({ min: 0, max: 3 }))
    .filter(([fence, inner]) => fence !== inner)
    .map(([fence, inner]) => `${ticks(fence)} [[Site]]${inner ? ` ${ticks(inner)}` : ''} ${ticks(fence)}`)
  const part = fc.oneof(span, fc.constant('[[Site]]'))

  it('rewrites every link outside code and none inside', () => {
    fc.assert(
      fc.property(fc.array(part, { minLength: 1, maxLength: 6 }), (parts) => {
        const expected = parts.map((p) => (p === '[[Site]]' ? '[[Site 2]]' : p))
        expect(rewriteLinks(parts.join(' and '), moved)).toBe(expected.join(' and '))
      })
    )
  })
})
