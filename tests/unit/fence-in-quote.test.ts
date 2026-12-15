/**
 * A code block or a figure written in a callout or a quote is one (PROGRESS.md decision 664, the fourth audit's
 * figures-outputs 10). Its lines start with `>`, and Stone took a fence to start at the margin, so a Python block in a
 * `[!note]` read as two lines of prose with no Run, and a chart in a callout as three lines of text, where Obsidian and
 * Stone's own export draw them.
 */
import { EditorState, Text } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { closesFence, fenceBodyLines, fenceOpening } from '../../src/shared/fences'
import { proseLines } from '../../src/shared/visible-text'
import { parseNote } from '../../src/main/vault/parse'
import { noteProblems, type ProblemLookup } from '../../src/shared/problems'
import { rewriteLinks } from '../../src/shared/link-rewrite'
import { markdownToHtml } from '../../src/shared/markdown-html'
import { hoverBlocks } from '../../src/shared/hover-markdown'
import { codeBlocks } from '../../src/shared/code-format'
import { scanFences } from '../../src/renderer/src/editor/fence-index'
import { factsOf, FENCE_MARK, markedFences } from '../../src/renderer/src/editor/line-facts'
import { otherFences } from '../../src/renderer/src/lib/other-fences'
import { fenceSpans } from '../../src/renderer/src/lib/md-structure'
import { blockAt } from '../../src/renderer/src/editor/blocks'

/** A Python block in a callout, then a tag in prose. */
const CALLOUT = ['> [!note] Code', '> ```python', '> if x: #notatag', '>     print("[[Missing]]")', '> ```', '#tag']

describe('a fence’s quote marks (decision 664)', () => {
  it('are read past, and say how deep in quotes the fence is', () => {
    expect(fenceOpening('> ```python')).toEqual({ mark: '```', info: 'python', depth: 1 })
    expect(fenceOpening('>~~~')).toEqual({ mark: '~~~', info: '', depth: 1 })
    expect(fenceOpening('> > ```chart')).toEqual({ mark: '```', info: 'chart', depth: 2 })
    expect(fenceOpening('>> ```js')).toEqual({ mark: '```', info: 'js', depth: 2 })
    expect(fenceOpening('   > ```js')).toEqual({ mark: '```', info: 'js', depth: 1 })
    expect(fenceOpening('```js')).toEqual({ mark: '```', info: 'js', depth: 0 })
    expect([fenceOpening('> text ```'), fenceOpening('> ```a```'), fenceOpening('>')]).toEqual([null, null, null])
  })

  it('close a fence only at its own depth', () => {
    const quoted = fenceOpening('> ```python')!
    expect(['> ```', '>```', '```', '>> ```', '> ````', '> ~~~'].map((line) => closesFence(line, quoted))).toEqual([
      true, true, false, false, true, false
    ])
    expect(closesFence('> ```', fenceOpening('```')!)).toBe(false)
  })

  it('are taken off the code with one space, so the code keeps its own indent', () => {
    expect(fenceBodyLines('> ```python', ['> if x:', '>     y()', '>', '>print(1)'])).toEqual([
      'if x:', '    y()', '', 'print(1)'
    ])
    expect(fenceBodyLines('> > ```js', ['> > a', '>>   b'])).toEqual(['a', '  b'])
  })

  it('are taken off a block under a list item in a quote, with the item’s indent', () => {
    expect(fenceBodyLines('>   ```py', ['>   x = 1', '>     y'])).toEqual(['x = 1', '  y'])
  })
})

describe('the readers of a note, with a code block in a callout (decision 664)', () => {
  it('know the block’s lines are code, not prose', () => {
    expect(proseLines(CALLOUT)).toEqual([true, false, false, false, false, true])
  })

  it('index only the tag and links outside the code', () => {
    const meta = parseNote('x.md', '/v/x.md', CALLOUT.join('\n'), { mtimeMs: 0, birthtimeMs: 0, size: 0 }).meta
    expect([meta.tags, meta.links]).toEqual([['tag'], []])
  })

  it('mark no problem in the code, and check a query in a callout without its marks', () => {
    const lookup: ProblemLookup = { note: () => null, view: (name) => name === 'Kept', isNote: () => false }
    expect(noteProblems(CALLOUT.join('\n'), lookup)).toEqual([])
    const query = ['> [!example]', '> ```stone', '> view: Kept', '> ```'].join('\n')
    expect(noteProblems(query, lookup)).toEqual([])
    expect(noteProblems(query.replace('Kept', 'Gone'), lookup).map((problem) => problem.message)).toEqual([
      'There is no saved view named "Gone".'
    ])
  })

  it('leave a link in the code as written when its note is renamed', () => {
    const source = { before: 'Index.md', after: 'Index.md' }
    const renamed = { source, moves: new Map([['A.md', 'B.md']]), resolve: () => 'A.md' }
    const note = '> ```md\n> [[A]]\n> ```\n> [[A]]'
    expect(rewriteLinks(note, renamed)).toBe('> ```md\n> [[A]]\n> ```\n> [[B]]')
  })

  it('show the block in a hover as code, its marks taken off', () => {
    expect(hoverBlocks(CALLOUT.slice(1, 5).join('\n'))).toEqual([
      { kind: 'code', lang: 'python', text: 'if x: #notatag\n    print("[[Missing]]")' }
    ])
  })

  it('print the block as code inside the callout, as before', () => {
    const { html } = markdownToHtml(CALLOUT.slice(0, 5).join('\n'))
    expect(html).toMatch(/^<div class="callout callout--info">.*<pre class="md-code" data-lang="python">/s)
    expect(html).toContain('<code>if x: #notatag\n    print(&quot;[[Missing]]&quot;)</code></pre></div>')
  })

  it('leave a block in a quote out of the language tools, which read code at the margin', () => {
    expect(codeBlocks(CALLOUT)).toEqual([])
    expect(codeBlocks(['```py', 'x', '```']).map((block) => block.body)).toEqual(['x'])
  })
})

describe('the editor’s readers, with a code block and a figure in callouts (decision 664)', () => {
  const NOTE = [...CALLOUT, '', '> [!example] Chart', '> ```chart', '> x: 1..3', '> n', '> ```', 'after']

  it('index both as fenced regions', () => {
    expect(scanFences(Text.of(NOTE)).regions.map(({ lang, start, end }) => ({ lang, start, end }))).toEqual([
      { lang: 'python', start: 2, end: 5 },
      { lang: 'chart', start: 9, end: 12 }
    ])
  })

  it('mark their fence lines and pair them', () => {
    const doc = Text.of(NOTE)
    const facts = factsOf(doc)
    expect([2, 5, 9, 12].map((n) => facts.is(n, FENCE_MARK))).toEqual([true, true, true, true])
    expect(markedFences(doc).ranges).toEqual([{ start: 2, end: 5 }, { start: 9, end: 12 }])
  })

  it('move a quote that opens with a block whole by its handle, not the block alone', () => {
    const state = EditorState.create({ doc: ['> ```py', '> x', '> ```', '> after', '', 'prose'].join('\n') })
    expect(blockAt({ state } as EditorView, 1)).toEqual({ first: 1, last: 4 })
  })

  it('list the figure, and span both blocks', () => {
    expect(otherFences(NOTE.join('\n'))).toEqual([{ info: 'chart', line: 9, what: 'figure' }])
    expect(fenceSpans(NOTE)).toEqual([{ start: 1, end: 4 }, { start: 8, end: 11 }])
  })
})

describe('a fence in a quote, for any depth and code', () => {
  it('opens and closes at its depth, and gives back the code it holds', () => {
    const line = fc.stringMatching(/^[a-z (){}=:]{0,12}$/)
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 3 }), fc.array(line, { maxLength: 6 }), (depth, code) => {
        const marks = '> '.repeat(depth)
        const opening = fenceOpening(`${marks}\`\`\`py`)!
        expect(opening.depth).toBe(depth)
        expect(closesFence(`${marks}\`\`\``, opening)).toBe(true)
        expect(closesFence(`${'> '.repeat(depth + 1)}\`\`\``, opening)).toBe(false)
        expect(fenceBodyLines(`${marks}\`\`\`py`, code.map((text) => `${marks}${text}`))).toEqual(code)
      })
    )
  })
})
