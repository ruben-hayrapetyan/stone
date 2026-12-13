import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { codeBlocks } from '@shared/code-format'
import {
  applyTextEdits,
  changeReport,
  fileUriPath,
  insideBlocks,
  targetOfPath,
  textChanges,
  workspaceEdits,
  type LspTextEdit
} from '@shared/lsp-edits'

const edit = (line: number, character: number, endLine: number, endCharacter: number, newText: string): LspTextEdit => ({
  range: { start: { line, character }, end: { line: endLine, character: endCharacter } },
  newText
})

describe('fileUriPath', () => {
  it('reads the path of a file URI, with escaped characters put back', () => {
    expect(fileUriPath('file:///Users/me/My%20Vault/Note.md.py')).toBe('/Users/me/My Vault/Note.md.py')
  })

  it('reads a Windows drive path without the slash before the drive', () => {
    expect(fileUriPath('file:///C:/Vault/a.py')).toBe('C:/Vault/a.py')
  })

  it('gives nothing for a URI that is not a file', () => {
    expect(fileUriPath('untitled:Untitled-1')).toBeNull()
  })
})

describe('targetOfPath', () => {
  it('reads a note’s copy beside it as that note', () => {
    expect(targetOfPath('/v/Notes/Plan.md.py', '/v')).toEqual({ kind: 'note', notePath: 'Notes/Plan.md' })
  })

  it('reads a copy of one block as that block of the note (decision 514)', () => {
    expect(targetOfPath('/v/Notes/Plan.md.2.c', '/v')).toEqual({ kind: 'note', notePath: 'Notes/Plan.md', part: 2 })
    expect(targetOfPath('/v/Notes/Plan.md.v2.c', '/v')).toEqual({ kind: 'file', relPath: 'Notes/Plan.md.v2.c' })
  })

  it('reads any other file in the vault as a file there', () => {
    expect(targetOfPath('/v/lib/helpers.py', '/v/')).toEqual({ kind: 'file', relPath: 'lib/helpers.py' })
  })

  it('reads a file outside the vault as outside, including a folder that only starts with the vault’s name', () => {
    expect(targetOfPath('/usr/lib/python3/builtins.pyi', '/v')).toEqual({ kind: 'outside', path: '/usr/lib/python3/builtins.pyi' })
    expect(targetOfPath('/vault2/a.py', '/vault')).toEqual({ kind: 'outside', path: '/vault2/a.py' })
  })
})

describe('workspaceEdits', () => {
  it('reads edits given by document', () => {
    const one = [edit(0, 0, 0, 1, 'x')]
    expect(workspaceEdits({ changes: { 'file:///a.py': one } })).toEqual({ files: [{ uri: 'file:///a.py', edits: one }], skipped: 0 })
  })

  it('reads edits given as document changes, and counts creating, renaming or deleting a file as left out', () => {
    const one = [edit(1, 0, 1, 2, 'y')]
    expect(
      workspaceEdits({
        documentChanges: [{ textDocument: { uri: 'file:///b.py', version: 3 }, edits: one }, { kind: 'create', uri: 'file:///c.py' }]
      })
    ).toEqual({ files: [{ uri: 'file:///b.py', edits: one }], skipped: 1 })
  })

  it('puts the edits for one document together, wherever they came from', () => {
    const a = edit(0, 0, 0, 0, 'a')
    const b = edit(1, 0, 1, 0, 'b')
    expect(workspaceEdits({ changes: { 'file:///a.py': [a] }, documentChanges: [{ textDocument: { uri: 'file:///a.py' }, edits: [b] }] }).files).toEqual([
      { uri: 'file:///a.py', edits: [a, b] }
    ])
  })

  it('reads no edit as nothing to do', () => {
    expect(workspaceEdits(null)).toEqual({ files: [], skipped: 0 })
    expect(workspaceEdits({})).toEqual({ files: [], skipped: 0 })
  })
})

describe('applyTextEdits', () => {
  it('applies edits given in any order, each against the text as it was', () => {
    expect(applyTextEdits('one two\nthree', [edit(1, 0, 1, 5, '3'), edit(0, 4, 0, 7, '2')])).toBe('one 2\n3')
  })

  it('inserts at a point, and keeps two inserts at one point in the order given', () => {
    expect(applyTextEdits('ab', [edit(0, 1, 0, 1, 'X'), edit(0, 1, 0, 1, 'Y')])).toBe('aXYb')
  })

  it('reads a position past a line’s end as its end, and past the last line as the text’s end', () => {
    expect(applyTextEdits('ab\ncd', [edit(0, 9, 0, 9, '!')])).toBe('ab!\ncd')
    expect(applyTextEdits('ab\ncd', [edit(7, 0, 7, 0, '!')])).toBe('ab\ncd!')
  })
})

describe('textChanges', () => {
  it('turns edits into changes at offsets, first to last', () => {
    expect(textChanges('ab\ncd', [edit(1, 1, 1, 2, 'X'), edit(0, 0, 0, 1, 'Y')])).toEqual([
      { from: 0, to: 1, insert: 'Y' },
      { from: 4, to: 5, insert: 'X' }
    ])
  })
})

describe('insideBlocks', () => {
  const note = 'Prose with total.\n\n```python\ntotal = 1\nprint(total)\n```\n\n```js\nlet total\n```\n'

  it('keeps the edits inside blocks of the language, and counts the rest', () => {
    const inBlock = edit(3, 0, 3, 5, 'sum')
    const inProse = edit(0, 11, 0, 16, 'sum')
    const inOtherLanguage = edit(8, 4, 8, 9, 'sum')
    expect(insideBlocks(note, 'python', [inBlock, inProse, inOtherLanguage])).toEqual({ kept: [inBlock], outside: 2 })
  })

  it('keeps an edit that runs to the start of the closing fence, as a whole-body replacement does', () => {
    const body = edit(3, 0, 5, 0, 'total = 2\n')
    expect(insideBlocks(note, 'python', [body]).kept).toEqual([body])
  })

  it('does not keep an edit that reaches into a fence', () => {
    expect(insideBlocks(note, 'python', [edit(2, 3, 3, 0, '')]).outside).toBe(1)
    expect(insideBlocks(note, 'python', [edit(4, 0, 5, 1, '')]).outside).toBe(1)
  })
})

describe('changeReport', () => {
  it('says how many places changed in how many files', () => {
    expect(changeReport({ places: 1, files: 1 })).toBe('Changed 1 place.')
    expect(changeReport({ places: 5, files: 2 })).toBe('Changed 5 places in 2 files.')
  })

  it('says what was left out, and why', () => {
    expect(changeReport({ places: 2, files: 1, outsideVault: 1, outsideBlocks: 3, stale: 1, skipped: 1 })).toBe(
      'Changed 2 places. Left out: 1 file outside the vault, 3 changes outside code blocks, 1 note that changed since, 1 file to create, rename or delete.'
    )
  })

  it('says when nothing changed', () => {
    expect(changeReport({ places: 0, files: 0 })).toBe('Nothing to change.')
    expect(changeReport({ places: 0, files: 0, outsideVault: 2 })).toBe('Nothing was changed. Left out: 2 files outside the vault.')
  })
})

describe('edits, for any text and edits', () => {
  const text = fc.array(fc.stringMatching(/^[a-z ]{0,6}$/), { minLength: 1, maxLength: 6 }).map((lines) => lines.join('\n'))

  it('applies edits as their changes do, one after another from the end', () => {
    fc.assert(
      fc.property(text, fc.array(fc.tuple(fc.nat(8), fc.nat(8), fc.nat(8), fc.nat(8), fc.stringMatching(/^[A-Z]{0,3}$/)), { maxLength: 4 }), (source, raw) => {
        // Non-overlapping edits: each takes its own line, which is how servers send them.
        const lines = source.split('\n')
        const edits = raw
          .map(([line, a, b, , newText]) => ({ line: line % lines.length, a, b, newText }))
          .filter((e, i, all) => all.findIndex((other) => other.line === e.line) === i)
          .map((e) => edit(e.line, Math.min(e.a, e.b), e.line, Math.max(e.a, e.b), e.newText))
        let expected = source
        for (const change of [...textChanges(source, edits)].reverse()) expected = expected.slice(0, change.from) + change.insert + expected.slice(change.to)
        expect(applyTextEdits(source, edits)).toBe(expected)
      })
    )
  })

  it('never changes a line outside a block of the language', () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom('prose', '```python', '```', 'x = 1', ''), { maxLength: 10 }), fc.nat(12), fc.nat(12), (lines, a, b) => {
        const note = lines.join('\n')
        const { kept } = insideBlocks(note, 'python', [edit(Math.min(a, b), 0, Math.max(a, b), 0, 'CHANGED\n')])
        // Everything but the bodies of python blocks: the fences, and the lines outside any block.
        const frame = (all: string[]): string[] => {
          const bodies = new Set(codeBlocks(all).filter((block) => block.lang === 'python').flatMap((block) => Array.from({ length: block.end - block.start - 1 }, (_, i) => block.start + 1 + i)))
          return all.filter((_, index) => !bodies.has(index))
        }
        expect(frame(applyTextEdits(note, kept).split('\n'))).toEqual(frame(note.split('\n')))
      })
    )
  })
})
