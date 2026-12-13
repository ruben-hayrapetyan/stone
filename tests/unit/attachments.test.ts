import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  assetPathOf,
  embedKind,
  isBareName,
  isExternalUrl,
  isShownKind,
  openRefusal,
  parseEmbed,
  resolveAssetPath,
  resolveAssetUrl,
  toDocumentUrl,
  toProtocolUrl,
  withEmbedWidth
} from '../../src/shared/attachments'

/**
 * Attachments and embeds: their URLs, their kind, their size and page (PROGRESS.md decision 229). A note whose
 * name ends in a dot and digits, `Release 1.2` or `Meeting 2026.01.15`, was taken for a file with the extension
 * `.2`: its embed showed a file chip instead of the note, and a link to such a note that did not exist was never
 * flagged.
 */

describe('attachment URLs', () => {
  it('encodes each part of a vault path, and drops a leading slash', () => {
    expect(toProtocolUrl('Attachments/my pic #1.png')).toBe('stone-file://vault/Attachments/my%20pic%20%231.png')
    expect(toProtocolUrl('//a.png')).toBe('stone-file://vault/a.png')
  })

  it('encodes a library document’s absolute path, on either kind of system', () => {
    expect(toDocumentUrl('/Users/a/My Docs/x.pdf')).toBe('stone-file://doc/Users/a/My%20Docs/x.pdf')
    expect(toDocumentUrl('C:\\Docs\\x.pdf')).toBe('stone-file://doc/C%3A/Docs/x.pdf')
  })

  it('leaves a URL alone and resolves anything else in the vault', () => {
    expect(['https://x.com/a.png', 'mailto:a@b.c', 'data:image/png;base64,AA'].map(isExternalUrl)).toEqual([true, true, true])
    expect(['a.png', '/a.png', 'folder/a:b.png'].map(isExternalUrl)).toEqual([false, false, false])
    expect(resolveAssetUrl(parseEmbed(' https://x.com/a.png '), 'Attachments')).toBe('https://x.com/a.png')
    expect(resolveAssetUrl(parseEmbed('my%20pic.png'), 'Attachments')).toBe(
      'stone-file://vault/Attachments/my%20pic.png?by-name'
    )
  })

  it('marks a bare name, which main looks for in the attachments folder and then anywhere (decision 370)', () => {
    expect(resolveAssetUrl(parseEmbed('pic.png'), 'Attachments')).toBe('stone-file://vault/Attachments/pic.png?by-name')
    expect(resolveAssetUrl(parseEmbed('Pics/pic.png'), 'Attachments')).toBe('stone-file://vault/Pics/pic.png')
    expect(resolveAssetUrl(parseEmbed('/pic.png'), 'Attachments')).toBe('stone-file://vault/pic.png')
    expect(['pic.png', ' my%20pic.png ', 'Pics/pic.png', '/pic.png', 'https://x.com/pic.png'].map(isBareName)).toEqual([
      true, true, false, false, false
    ])
  })
})

describe('where an embed’s file is', () => {
  it('looks for a bare name in the attachments folder, and for a path from the vault root', () => {
    expect([resolveAssetPath(' a.png ', 'Attachments'), resolveAssetPath('img/a.png', 'Attachments'), resolveAssetPath('/a.png', 'Attachments')]).toEqual([
      'Attachments/a.png', 'img/a.png', 'a.png'
    ])
  })

  it('decodes an encoded path once, and takes a stray percent sign as written', () => {
    expect([assetPathOf('my%20pic.png', 'A'), assetPathOf('100%.png', 'A')]).toEqual(['A/my pic.png', 'A/100%.png'])
  })
})

describe('the kind of an embed', () => {
  it('knows pictures, videos, sounds and documents by their extension, past a query or a fragment', () => {
    expect(['a.PNG', 'a.jpeg?x=1', 'a.svg#v', 'b.mp4', 'b.mov', 'c.mp3', 'c.flac', 'd.pdf#page=2'].map(embedKind)).toEqual([
      'image', 'image', 'image', 'video', 'video', 'audio', 'audio', 'pdf'
    ])
  })

  it('takes a name without an extension, or with .md, for a note, and any other extension for a file', () => {
    expect(['Plan', 'Plan.md', 'Plan#Risks', 'Mr. Smith'].map(embedKind)).toEqual(['note', 'note', 'note', 'note'])
    expect(['data.csv', 'archive.7z', 'Book.docx'].map(embedKind)).toEqual(['file', 'file', 'file'])
  })

  it('takes a name ending in a dot and digits for a note, not a file', () => {
    expect(['Release 1.2', 'Meeting 2026.01.15', 'v2.0.1#Changes'].map(embedKind)).toEqual(['note', 'note', 'note'])
  })
})

describe('reading an embed', () => {
  it('reads a width, or a width and a height, from the last piece of the alias', () => {
    expect(parseEmbed('a.png', '300')).toMatchObject({ target: 'a.png', kind: 'image', width: 300, height: null, label: 'a.png' })
    expect(parseEmbed('a.png', 'A caption|300x200')).toMatchObject({ width: 300, height: 200, label: 'A caption' })
    expect(parseEmbed('a.png', '300 × 200')).toMatchObject({ width: 300, height: 200 })
    expect(parseEmbed(' a.png ', 'A|B')).toMatchObject({ target: 'a.png', width: null, label: 'A|B' })
  })

  it('reads a document’s page, the first by default, and drops any other fragment', () => {
    expect([parseEmbed('d.pdf#page=4').page, parseEmbed('d.pdf#PAGE=0').page, parseEmbed('d.pdf').page]).toEqual([4, 1, 1])
    expect(parseEmbed('d.pdf#other')).toMatchObject({ target: 'd.pdf', page: 1 })
  })

  it('keeps a note embed’s heading, which names the part embedded', () => {
    expect(parseEmbed('Plan#Risks')).toMatchObject({ target: 'Plan#Risks', kind: 'note', label: 'Plan#Risks' })
  })
})

describe('resizing an embed', () => {
  it('writes the width into a wiki embed, keeping its caption, or takes it out', () => {
    expect(withEmbedWidth('![[a.png]]', 300)).toBe('![[a.png|300]]')
    expect(withEmbedWidth('  ![[a.png|Cap|100]] ', 300)).toBe('  ![[a.png|Cap|300]] ')
    expect(withEmbedWidth('![[a.png|100]]', null)).toBe('![[a.png]]')
  })

  it('does the same in a markdown embed, title and all', () => {
    expect(withEmbedWidth('![Cap](a.png)', 300)).toBe('![Cap|300](a.png)')
    expect(withEmbedWidth('![100](a.png "t")', null)).toBe('![](a.png "t")')
  })

  it('leaves a line that is not a lone embed', () => {
    expect([withEmbedWidth('see ![[a.png]]', 300), withEmbedWidth('text', 300)]).toEqual([null, null])
  })
})

describe('embeds, for any name', () => {
  const word = fc.stringMatching(/^[A-Za-z][A-Za-z ]{0,8}$/)

  it('takes a name with a version or a date in it for a note', () => {
    fc.assert(
      fc.property(word, fc.array(fc.integer({ min: 0, max: 2099 }), { minLength: 1, maxLength: 3 }), (name, numbers) => {
        expect(embedKind(`${name} ${numbers.join('.')}`)).toBe('note')
      })
    )
  })

  it('resizes to any width and back to the same line', () => {
    fc.assert(
      fc.property(word, fc.integer({ min: 1, max: 4000 }), (caption, width) => {
        const line = `![[a.png|${caption.trim() || 'x'}]]`
        expect(withEmbedWidth(withEmbedWidth(line, width)!, null)).toBe(line)
      })
    )
  })
})

describe('the files Stone hands to the system’s app (decision 369)', () => {
  it('are pictures, films, sounds and PDFs, the kinds it shows', () => {
    const shown = ['pic.PNG', 'Docs/clip.mp4', 'song.mp3', 'Docs/paper.pdf']
    expect(shown.map((file) => openRefusal(file))).toEqual([null, null, null, null])
  })

  it('are the kinds a link opens, as their cards do (decision 371)', () => {
    const names = ['paper.pdf', 'pic.png', 'run.sh', 'Note.md', 'Board.canvas']
    expect(names.map((name) => isShownKind(name))).toEqual([true, true, false, false, false])
  })

  it('are never a script, a program or a file of another kind, which it names', () => {
    expect(openRefusal('Tools/run.sh')).toBe('Stone opens pictures, films, sounds and PDFs, and not "run.sh".')
    const others = ['app.exe', 'Setup.app', 'report.docx', 'Board.canvas', 'Note.md', 'Release 1.2', 'go.command']
    expect(others.filter((name) => openRefusal(name) === null)).toEqual([])
  })
})

describe('the files Stone hands to the system’s app, for any name (decision 369)', () => {
  const name = fc.stringMatching(/^[A-Za-z0-9 _-]{1,12}$/)
  const shown = fc.constantFrom('png', 'JPG', 'gif', 'webp', 'svg', 'mp4', 'mov', 'mp3', 'wav', 'flac', 'pdf')
  const SHOWN_RE = /^(png|jpe?g|gif|webp|svg|avif|bmp|mp4|webm|ogv|mov|mp3|wav|m4a|ogg|flac|pdf)$/
  const other = fc.stringMatching(/^[a-z]{1,5}$/).filter((ext) => !SHOWN_RE.test(ext))

  it('are those of the kinds it shows, and no others', () => {
    fc.assert(
      fc.property(name, shown, other, (base, kind, ext) => {
        expect(openRefusal(`Folder/${base}.${kind}`)).toBeNull()
        const refused = `Stone opens pictures, films, sounds and PDFs, and not "${base}.${ext}".`
        expect(openRefusal(`Folder/${base}.${ext}`)).toBe(refused)
      })
    )
  })
})
