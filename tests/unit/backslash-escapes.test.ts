/**
 * A backslash before a punctuation mark makes the mark a plain character, as CommonMark has it: `\*not bold\*` reads
 * "*not bold*" (PROGRESS.md decision 301). Only a hover read it so. The editor showed the backslashes. The export
 * printed `\*stars\*` as "\" and "stars\" in italics, and the excerpt as "\stars\". A heading `# C\# notes` titled
 * the note "C\# notes", and Clear formatting turned `\*x\*` into "\x\".
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { parseNote } from '../../src/main/vault/parse'
import { escapeHtml, markdownToHtml } from '../../src/shared/markdown-html'
import { noteExcerpt } from '../../src/shared/note-excerpt'
import { headingWords, withoutFormatting } from '../../src/shared/without-formatting'

const stat = { mtimeMs: 0, birthtimeMs: 0, size: 0 }
const html = (markdown: string): string => markdownToHtml(markdown).html
const ESCAPED = 'Escaped \\*stars\\* and \\[brackets\\] and a \\# hash and \\\\ slash.'

describe('a backslash escape (decision 301)', () => {
  it('prints its mark as a character in the export, never as markup', () => {
    expect(html(ESCAPED)).toBe('<p>Escaped *stars* and [brackets] and a # hash and \\ slash.</p>')
    expect(html('A \\<b\\> tag and \\&amp; written out.')).toBe('<p>A &lt;b&gt; tag and &amp;amp; written out.</p>')
    expect(html('See [a\\]b](Other.md).')).toBe('<p>See <a href="Other.md">a]b</a>.</p>')
  })

  it('is plain text inside a code span, as typed', () => {
    expect(html('Run `a\\*b` here.')).toBe('<p>Run <code>a\\*b</code> here.</p>')
  })

  it('reads as its mark in the excerpt and in a title', () => {
    expect(noteExcerpt(`${ESCAPED}\n`, 'Note.md')).toBe('Escaped *stars* and [brackets] and a # hash and \\ slash.')
    expect(headingWords('C\\# and \\*not\\* bold')).toBe('C# and *not* bold')
    expect(parseNote('Note.md', '/v/Note.md', '# C\\# notes\n', stat).meta.title).toBe('C# notes')
  })

  it('stays as typed under Clear formatting, which writes markdown back', () => {
    expect(withoutFormatting('\\*x\\* and **b**')).toBe('\\*x\\* and b')
    expect(withoutFormatting('`a\\*b` and \\_c\\_')).toBe('a\\*b and \\_c\\_')
  })
})

describe('a backslash escape, for any punctuation mark (decision 301)', () => {
  const mark = fc.constantFrom(...'!"#$%&\'()*+,-./:;<=>?@[\\]^_{|}~')

  it('is that mark, as plain text, wherever it is read', () => {
    fc.assert(
      fc.property(mark, (char) => {
        const written = `a\\${char}b`
        expect(html(written)).toBe(`<p>a${escapeHtml(char)}b</p>`)
        expect(headingWords(written)).toBe(`a${char}b`)
        expect(withoutFormatting(written)).toBe(written)
        expect(noteExcerpt(`${written}\n`, 'Note.md')).toBe(`a${char}b`)
      })
    )
  })
})
