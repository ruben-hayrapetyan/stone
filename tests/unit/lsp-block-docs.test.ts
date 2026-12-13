/**
 * A language with no notebook session shows a server each block as its own document (PROGRESS.md decision 514).
 * Decision 90 showed every block of a language as one program, which a notebook's blocks are; C, C++, Rust and Go
 * blocks each run on their own, yet clangd saw two C blocks with a `main` each as one program and reported
 * "redefinition of 'main'". Every document still keeps the note's lines where they are.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { docText, serverDocAt, serverDocs, virtualText } from '../../src/shared/lsp-docs'

const NOTE = [
  '# Two programs', //                     0
  '```c', //                               1
  'int main(void) { return 0; }', //       2
  '```', //                                3
  '```python', //                          4
  'x = 1', //                              5
  '```', //                                6
  '```c', //                               7
  'int main(void) { return 1; }', //       8
  '```', //                                9
  '```py', //                             10
  'print(x)', //                          11
  '```' //                                12
].join('\n')

/** The lines a document keeps, by their place in the note. */
const kept = (text: string): Record<number, string> =>
  Object.fromEntries(text.split('\n').flatMap((line, at) => (line === '' ? [] : [[at, line]])))

describe('the documents a note shows its servers (decision 514)', () => {
  it('are one for each block of a language with no notebook, and one for all of a notebook language’s', () => {
    const docs = serverDocs(NOTE)
    expect(docs.map(({ langId, part, text }) => [langId, part, kept(text)])).toEqual([
      ['c', 1, { 2: 'int main(void) { return 0; }' }],
      ['python', null, { 5: 'x = 1', 11: 'print(x)' }],
      ['c', 2, { 8: 'int main(void) { return 1; }' }]
    ])
    for (const doc of docs) expect(doc.text.split('\n')).toHaveLength(13)
  })

  it('keep every notebook language’s blocks together: JavaScript, shell and Java as well as Python', () => {
    for (const [fence, langId] of [['js', 'javascript'], ['bash', 'bash'], ['zsh', 'zsh'], ['java', 'java']]) {
      const note = ['```' + fence, 'one', '```', 'prose', '```' + fence, 'two', '```'].join('\n')
      expect(serverDocs(note).map(({ langId: id, part }) => [id, part])).toEqual([[langId, null]])
    }
  })

  it('part every other language’s blocks: TypeScript, Rust, Go and C++ as well as C', () => {
    for (const [fence, langId] of [['ts', 'typescript'], ['rust', 'rust'], ['go', 'go'], ['cpp', 'cpp']]) {
      const note = ['```' + fence, 'one', '```', '```' + fence, 'two', '```'].join('\n')
      expect(serverDocs(note).map(({ langId: id, part }) => [id, part])).toEqual([
        [langId, 1],
        [langId, 2]
      ])
    }
  })

  it('are none for prose and for blocks of a language Stone does not know', () => {
    expect(serverDocs('Just prose.\n```mermaid\ngraph TD\n```\n```\nplain\n```')).toEqual([])
  })
})

describe('the document holding a line (decision 514)', () => {
  it('is its block’s own for a language with no notebook, from fence to fence', () => {
    for (const line of [7, 8, 9]) expect(serverDocAt(NOTE, line)).toEqual(serverDocs(NOTE)[2])
    expect(serverDocAt(NOTE, 2)).toEqual(serverDocs(NOTE)[0])
  })

  it('is the language’s one document for a notebook language, and none in prose', () => {
    expect(serverDocAt(NOTE, 11)).toEqual(serverDocs(NOTE)[1])
    expect(serverDocAt(NOTE, 0)).toBeNull()
  })
})

describe('a document’s text, read again (decision 514)', () => {
  it('is the one block for a part, every block of the language for none, and blank for a block now gone', () => {
    expect(docText(NOTE, 'c', 2)).toBe(serverDocs(NOTE)[2].text)
    expect(docText(NOTE, 'python', null)).toBe(virtualText(NOTE, 'python'))
    expect(docText(NOTE, 'c', 3)).toBe('\n'.repeat(12))
  })
})

describe('the documents a note shows its servers, for any blocks (decision 514)', () => {
  const block = fc.record({
    fence: fc.constantFrom('c', 'rust', 'go', 'python', 'js', 'mermaid'),
    lines: fc.array(fc.stringMatching(/^[a-z][a-z ]{0,10}$/), { minLength: 1, maxLength: 3 })
  })

  it('show each block’s lines in one document, in their places, every other line blank', () => {
    fc.assert(
      fc.property(fc.array(block, { maxLength: 6 }), (blocks) => {
        const note = blocks.flatMap(({ fence, lines }) => ['prose', '```' + fence, ...lines, '```']).join('\n')
        const noteLines = note.split('\n')
        const docs = serverDocs(note)
        const shown = docs.flatMap((doc) => Object.keys(kept(doc.text)).map(Number))
        for (const doc of docs) {
          for (const [at, line] of Object.entries(kept(doc.text))) expect(line).toBe(noteLines[Number(at)])
        }
        expect(new Set(shown).size).toBe(shown.length)
        const known = blocks.filter(({ fence }) => fence !== 'mermaid')
        expect(shown.length).toBe(known.reduce((sum, { lines }) => sum + lines.filter(Boolean).length, 0))
        const isNotebook = ({ fence }: { fence: string }): boolean => ['python', 'js'].includes(fence)
        const notebooks = new Set(known.filter(isNotebook).map(({ fence }) => fence))
        expect(docs.length).toBe(notebooks.size + known.filter((each) => !isNotebook(each)).length)
      })
    )
  })
})
