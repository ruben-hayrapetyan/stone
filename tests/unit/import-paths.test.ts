/**
 * An imported folder keeps its folders (PROGRESS.md decision 342). Every note went into the import's destination
 * itself, so a vault's `Projects/Website.md` and `Archive/Website.md` came in as `Website` and `Website 2`, and a
 * Notion page's subpages lost the page they sat under.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  fromSavedPage,
  importedFolders,
  isPassedOver,
  keptFromSavedPage,
  isImportedFile,
  isNoteFile,
  notionLinks,
  pageFolders,
  relinkMarkdownNotes,
  pipesEscapedInTables,
  relinkNotePaths,
  savedPageFolders,
  stripNotionHash
} from '../../src/main/import-paths'
import { splitRow } from '../../src/renderer/src/editor/table'

const hash = '0123456789abcdef0123456789abcdef'

describe('a name from a Notion export', () => {
  it('loses the hash Notion appends, before an extension or at the end', () => {
    expect(stripNotionHash(`Trip ${hash}.md`)).toBe('Trip.md')
    expect(stripNotionHash(`Trip ${hash}`)).toBe('Trip')
    expect(stripNotionHash('Trip')).toBe('Trip')
    expect(stripNotionHash(`Trip${hash}`)).toBe(`Trip${hash}`)
  })
})

describe('the folders an imported note goes in (decision 342)', () => {
  it('are none for a note at the top of the export', () => {
    expect(importedFolders('')).toEqual([])
    expect(importedFolders('.')).toEqual([])
  })

  it('are the export’s own', () => {
    expect(importedFolders('Projects/Archive')).toEqual(['Projects', 'Archive'])
  })

  it('lose Notion’s hashes, and what no name may hold', () => {
    expect(importedFolders(`Trip ${hash}/Day one ${hash}`)).toEqual(['Trip', 'Day one'])
    expect(importedFolders('Plans: 2026')).toEqual(['Plans 2026'])
  })
})

describe('a name starting with a dot, in an imported folder (third audit, import 2)', () => {
  const HASH = '0123456789abcdef0123456789abcdef'

  it('is passed over when it is another app’s hidden file or folder', () => {
    for (const name of ['.obsidian', '.trash', '.DS_Store', '.git']) expect(isPassedOver(name)).toBe(true)
  })

  it('comes in when it is a Notion page or its folder, which carries Notion’s hash', () => {
    expect(isPassedOver(`.NET migration ${HASH}.md`)).toBe(false)
    expect(isPassedOver(`.NET migration ${HASH}`)).toBe(false)
    expect(isPassedOver('Home.md')).toBe(false)
  })

  it('names its folder without the dot, which the vault would hide', () => {
    expect(importedFolders(`.NET migration ${HASH}/Steps ${HASH}`)).toEqual(['NET migration', 'Steps'])
  })
})

describe('the folders an imported note goes in, for any names (decision 342)', () => {
  it('are the export’s, with or without hashes', () => {
    const name = fc.stringMatching(/^[A-Za-z0-9][A-Za-z0-9 ]{0,10}[A-Za-z0-9]$/)
    fc.assert(
      fc.property(fc.array(fc.tuple(name, fc.boolean()), { minLength: 1, maxLength: 4 }), (parts) => {
        const exportDir = parts.map(([part, hashed]) => (hashed ? `${part} ${hash}` : part)).join('/')
        expect(importedFolders(exportDir)).toEqual(parts.map(([part]) => part.replace(/\s+/g, ' ')))
      })
    )
  })
})

describe('an imported note’s links by path (decision 346)', () => {
  const placed = new Map([
    ['projects/website', 'Imported/Projects/Website'],
    ['archive/website', 'Imported/Archive/Website'],
    ['home', 'Home']
  ])

  it('lead to where the notes went, and read as they did', () => {
    expect(relinkNotePaths('See [[Projects/Website]] and [[archive/website.md#Plan|the old one]].', placed)).toBe(
      'See [[Imported/Projects/Website|Projects/Website]] and [[Imported/Archive/Website#Plan|the old one]].'
    )
  })

  it('embed what they embedded', () => {
    expect(relinkNotePaths('![[Projects/Website]]', placed)).toBe('![[Imported/Projects/Website]]')
  })

  it('are left alone when they name a note by its name, one the export did not hold, or one that stayed put', () => {
    const body = 'See [[Website]], [[Elsewhere/Website]], [[Projects/Website.png]], [[Home]] and [[]].'
    expect(relinkNotePaths(body, placed)).toBe(body)
    expect(relinkNotePaths('[[Notes/Plan]]', new Map([['notes/plan', 'Notes/Plan']]))).toBe('[[Notes/Plan]]')
  })
})

describe('an imported note’s links by path, for any path (decision 346)', () => {
  it('lead to the note under the destination', () => {
    const part = fc.stringMatching(/^[A-Za-z0-9][A-Za-z0-9 ]{0,8}[A-Za-z0-9]$/)
    fc.assert(
      fc.property(fc.array(part, { minLength: 2, maxLength: 4 }), (parts) => {
        const target = parts.join('/')
        const placedAt = new Map([[target.toLowerCase(), `Imported/${target}`]])
        expect(relinkNotePaths(`[[${target}]]`, placedAt)).toBe(`[[Imported/${target}|${target}]]`)
      })
    )
  })
})

describe('an imported note’s markdown links to the export’s notes (third audit, import 7)', () => {
  const notes = new Map([
    ['ideas', 'Imported/Markdown/Ideas 2'],
    ['projects/website', 'Imported/Markdown/Projects/Website 2'],
    ['q&a: setup', 'Imported/Markdown/Q&A setup'],
    ['daily/2024-01-02', 'Imported/Markdown/Daily/2024-01-02'],
    ['guide/install', 'Imported/Site/guide/install']
  ])

  it('lead where each note went, from the vault’s root, keeping a heading and a title', () => {
    const body = '[ideas](Ideas.md) and [website](Projects/Website.md#Launch "The site")'
    expect(relinkMarkdownNotes(body, '', notes)).toBe(
      '[ideas](/Imported/Markdown/Ideas%202.md) and ' +
        '[website](/Imported/Markdown/Projects/Website%202.md#Launch "The site")'
    )
  })

  it('are read from the note’s folder, then from the export’s root, as Obsidian writes a path in the vault', () => {
    expect(relinkMarkdownNotes('[site](../Projects/Website.md)', 'Daily', notes)).toBe(
      '[site](/Imported/Markdown/Projects/Website%202.md)'
    )
    expect(relinkMarkdownNotes('[site](Projects/Website.md)', 'Daily', notes)).toBe(
      '[site](/Imported/Markdown/Projects/Website%202.md)'
    )
    expect(relinkMarkdownNotes('[site](/Projects/Website.md)', 'Daily', notes)).toBe(
      '[site](/Imported/Markdown/Projects/Website%202.md)'
    )
  })

  it('lead to a note written under another name, and to a page that came as a note', () => {
    expect(relinkMarkdownNotes('[setup](Q%26A%3A%20setup.md)', '', notes)).toBe(
      '[setup](/Imported/Markdown/Q%26A%20setup.md)'
    )
    expect(relinkMarkdownNotes('[the install guide](guide/install.html)', '', notes)).toBe(
      '[the install guide](/Imported/Site/guide/install.md)'
    )
  })

  it('leave a picture, a web page, a file that is no note, and a note the export did not hold', () => {
    const body = '![](Ideas.md) [w](https://x.org/a.md) [pdf](Ideas.pdf) [gone](Gone.md) [here](#Heading)'
    expect(relinkMarkdownNotes(body, '', notes)).toBe(body)
  })
})

describe('pageFolders (third audit, import 12)', () => {
  const a = `Meeting notes ${hash}`
  const b = `Meeting notes ${hash.replace(/0/g, '9')}`
  const written = new Map([
    [a, ['Meeting notes']],
    [b, ['Meeting notes 2']],
    [`${b}/Agenda ${hash}`, ['Meeting notes 2', 'Agenda']],
    [`.NET migration ${hash}`, ['.NET migration']]
  ])

  it('puts a page’s subpages in a folder named as the page was written, two pages of one name apart', () => {
    expect(pageFolders(a, written)).toEqual(['Meeting notes'])
    expect(pageFolders(b, written)).toEqual(['Meeting notes 2'])
    expect(pageFolders(`${b}/Agenda ${hash}`, written)).toEqual(['Meeting notes 2', 'Agenda'])
  })

  it('drops a page name’s leading dots from its folder, as the vault hides a folder that has one', () => {
    expect(pageFolders(`.NET migration ${hash}`, written)).toEqual(['NET migration'])
  })

  it('names a folder with no page of its own as the export does, under its parent’s', () => {
    expect(pageFolders('', written)).toEqual([])
    expect(pageFolders(`Files ${hash}`, written)).toEqual(['Files'])
    expect(pageFolders(`${b}/Files ${hash}`, written)).toEqual(['Meeting notes 2', 'Files'])
  })
})

describe('a Notion page’s links to the export’s pages (decision 349)', () => {
  const trip = `Trip ${hash}`
  const pages = new Map([
    [`trip ${hash}/meeting notes ${hash}`, 'Imported/Trip/Meeting notes'],
    [`archive ${hash}/meeting notes ${hash}`, 'Imported/Archive/Meeting notes 2'],
    [`sale ${hash}`, 'Imported/Sale']
  ])

  it('lead by path to where each page went, reading as they did', () => {
    const body = `See [Meeting notes](Meeting%20notes%20${hash}.md) and [the sale](../Sale%20${hash}.md).`
    expect(notionLinks(body, trip, pages)).toBe(
      'See [[Imported/Trip/Meeting notes|Meeting notes]] and [[Imported/Sale|the sale]].'
    )
  })

  it('are read from the page’s own folder, so two pages of one name stay apart', () => {
    const link = `[Meeting notes](Archive%20${hash}/Meeting%20notes%20${hash}.md)`
    expect(notionLinks(link, '', pages)).toBe('[[Imported/Archive/Meeting notes 2|Meeting notes]]')
  })

  it('name a page the export did not hold by its name, as before', () => {
    expect(notionLinks(`[Elsewhere](Elsewhere%20${hash}.md)`, '', pages)).toBe('[[Elsewhere]]')
    expect(notionLinks(`[It](Elsewhere%20${hash}.md)`, '', pages)).toBe('[[Elsewhere|It]]')
  })

  it('lead to a page whose name holds brackets, as Notion leaves them in the address (third audit, import 6)', () => {
    const budget = new Map([[`budget (2024) ${hash}`, 'Imported/Budget (2024)']])
    expect(notionLinks(`[Budget (2024)](Budget%20(2024)%20${hash}.md)`, '', budget)).toBe(
      '[[Imported/Budget (2024)|Budget (2024)]]'
    )
    expect(notionLinks(`[Budget](<Budget (2024) ${hash}.html> "Budget")`, '', budget)).toBe(
      '[[Imported/Budget (2024)|Budget]]'
    )
  })

  it('leave a web page as it was written', () => {
    const body = '[Spec](https://example.org/spec.md)'
    expect(notionLinks(body, '', pages)).toBe(body)
  })

  it('take a stray % in a page’s path as written (decision 483)', () => {
    expect(notionLinks('[the deal](50%off.md)', '', pages)).toBe('[[50%off|the deal]]')
  })
})

describe('a Notion page’s links, for any page (decision 349)', () => {
  it('lead to where the page went', () => {
    const name = fc.stringMatching(/^[A-Za-z0-9][A-Za-z0-9 ]{0,10}[A-Za-z0-9]$/)
    fc.assert(
      fc.property(name, name, (folder, page) => {
        const href = `${encodeURIComponent(`${folder} ${hash}`)}/${encodeURIComponent(`${page} ${hash}`)}.md`
        const placedAt = new Map([[`${folder} ${hash}/${page} ${hash}`.toLowerCase(), `Imported/${folder}/${page}`]])
        expect(notionLinks(`[x](${href})`, '', placedAt)).toBe(`[[Imported/${folder}/${page}|x]]`)
      })
    )
  })
})

describe('the files an imported folder brings beside its notes (decision 356)', () => {
  it('are every file that is no note: sounds, films, and files only another app opens', () => {
    const names = ['Recording.m4a', 'clip.mp4', 'Report.docx', 'photo.avif', 'Archive.zip', 'paper.PDF', 'a.png']
    names.push('db.csv')
    for (const name of names) {
      expect(isImportedFile(name, 'markdown')).toBe(true)
    }
  })

  it('are not the notes, a canvas, or the files Windows keeps in a folder', () => {
    for (const name of ['Note.md', 'Page.html', 'Old.htm', 'Read.markdown', 'Board.canvas']) {
      expect(isImportedFile(name, 'markdown')).toBe(false)
    }
    expect(isImportedFile('Thumbs.db', 'notion')).toBe(false)
    expect(isImportedFile('desktop.ini', 'markdown')).toBe(false)
  })
})

describe('a folder’s plain text file (third audit, import 19)', () => {
  it('is a file in a markdown folder or a Notion export, as Obsidian keeps it, and Stone opens it as one', () => {
    // It came in as a note, `todo.txt` as `todo 2.md` beside `todo.md`, its `# a shell comment` a heading.
    expect(isNoteFile('todo.txt', 'markdown')).toBe(false)
    expect(isImportedFile('todo.txt', 'markdown')).toBe(true)
    expect(isImportedFile('Notes.TXT', 'notion')).toBe(true)
  })

  it('is a note from Apple Notes, whose exports are plain text', () => {
    expect(isNoteFile('Groceries.txt', 'appleNotes')).toBe(true)
    expect(isImportedFile('Groceries.txt', 'appleNotes')).toBe(false)
  })

  it('leaves the other notes notes, from any folder', () => {
    for (const kind of ['markdown', 'notion', 'appleNotes'] as const) {
      expect(['Note.md', 'Page.html', 'Old.htm', 'Read.markdown'].map((name) => isNoteFile(name, kind))).toEqual([
        true,
        true,
        true,
        true
      ])
      expect(isNoteFile('photo.png', kind)).toBe(false)
    }
  })
})

describe('the files an imported folder brings, for any name (decision 356)', () => {
  it('take every kind but a note’s', () => {
    const name = fc.stringMatching(/^[A-Za-z0-9][A-Za-z0-9 ]{0,10}$/)
    const kind = fc.constantFrom('m4a', 'mp4', 'docx', 'xlsx', 'zip', 'mov', 'flac', 'key', 'csv')
    fc.assert(
      fc.property(name, kind, (base, extension) => {
        expect(isImportedFile(`${base}.${extension}`, 'markdown')).toBe(true)
        expect(isImportedFile(`${base}.md`, 'markdown')).toBe(false)
      })
    )
  })
})

describe('a link the import writes in a table row (third audit, import 5)', () => {
  it('has its pipe escaped, so the row keeps its cells', () => {
    const table = ['| Task | Status |', '| --- | --- |', '| [[Imported/Tasks/Fix bug|Fix bug]] | Done |'].join('\n')
    expect(pipesEscapedInTables(table).split('\n')[2]).toBe('| [[Imported/Tasks/Fix bug\\|Fix bug]] | Done |')
  })

  it('escapes every link and embed of every row, a table without outer pipes too, and none twice', () => {
    const table = ['Name | Seen', ':-- | --:', '[[A|a]] and [[B\\|b]] | ![[pic.png|300]]', 'After | [[C|c]]'].join('\n')
    expect(pipesEscapedInTables(table).split('\n').slice(2)).toEqual([
      '[[A\\|a]] and [[B\\|b]] | ![[pic.png\\|300]]',
      'After | [[C\\|c]]'
    ])
  })

  it('leaves a link outside a table, and a table ends at the first line without a pipe', () => {
    const text = ['See [[A|a]].', '', '| T |', '| - |', '| [[B|b]] |', 'No pipe here.', 'Then [[C|c]].'].join('\n')
    expect(pipesEscapedInTables(text).split('\n')).toEqual([
      'See [[A|a]].', '', '| T |', '| - |', '| [[B\\|b]] |', 'No pipe here.', 'Then [[C|c]].'
    ])
    expect(pipesEscapedInTables('Odd | [[A|a]]\n---')).toBe('Odd | [[A|a]]\n---')
  })

  it('leaves a table written in fenced code as it stands', () => {
    const code = ['~~~~md', '| T |', '| - |', '| [[A|a]] |', '~~~', '| [[B|b]] |', '~~~~', '| [[C|c]] |'].join('\n')
    expect(pipesEscapedInTables(code)).toBe(code)
    const fenced = ['```', '| T |', '| - |', '```', '| U |', '| - |', '| [[A|a]] |'].join('\n')
    expect(pipesEscapedInTables(fenced).split('\n')[6]).toBe('| [[A\\|a]] |')
  })
})

describe('a link the import writes in a table row, for any links (third audit, import 5)', () => {
  const part = fc
    .string({ minLength: 1, maxLength: 8 })
    .filter((text) => !/[[\]|\\\n]/.test(text) && text.trim() === text)
  const cell = fc.tuple(part, part).map(([target, label]) => `[[${target}|${label}]]`)

  it('keeps each row at its cells, and escapes nothing twice', () => {
    fc.assert(
      fc.property(fc.array(cell, { minLength: 1, maxLength: 4 }), (cells) => {
        const table = [cells.map(() => 'H'), cells.map(() => '-'), cells].map((row) => `| ${row.join(' | ')} |`)
        const escaped = pipesEscapedInTables(table.join('\n'))
        expect(splitRow(escaped.split('\n')[2])).toEqual(cells)
        expect(pipesEscapedInTables(escaped)).toBe(escaped)
      })
    )
  })
})

// A page saved by a browser, `Article.html` with `Article_files/`, brought its scripts and styles in as attachments and
// an advert's frame as a note (decision 600).
describe('a page saved with its files (decision 600)', () => {
  const pages = savedPageFolders(['Article.html', 'News/Today.htm', 'Notes.md'])

  it('has its files in the folder named after it, beside it', () => {
    expect([...pages].sort()).toEqual(['Article_files', 'News/Today_files'])
  })

  it('brings no note from that folder, only the pictures, sound and video the page shows', () => {
    expect(fromSavedPage('Article_files/ad-frame.html', pages)).toBe(true)
    expect(fromSavedPage('News/Today_files/deep/frame.htm', pages)).toBe(true)
    for (const kept of ['photo.png', 'Photo.JPEG', 'logo.svg', 'clip.mp4', 'talk.m4a']) {
      expect(keptFromSavedPage(`Article_files/${kept}`, pages)).toBe(true)
    }
    for (const left of ['style.css', 'app.js', 'font.woff2', 'data.json']) {
      expect(keptFromSavedPage(`Article_files/${left}`, pages)).toBe(false)
    }
  })

  it('leaves every other file as it was: beside the page, in a folder named otherwise, or with no page', () => {
    for (const other of ['style.css', 'Article files/app.js', 'Other_files/app.js', 'Article_filesx/app.js']) {
      expect(fromSavedPage(other, pages)).toBe(false)
      expect(keptFromSavedPage(other, pages)).toBe(true)
    }
  })
})
