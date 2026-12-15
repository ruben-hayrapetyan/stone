import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { closesFence, fenceBodyLines, fenceOpening } from '../../src/shared/fences'
import { proseLines } from '../../src/shared/visible-text'
import { parseNote } from '../../src/main/vault/parse'
import { noteProblems, type ProblemLookup } from '../../src/shared/problems'
import { hoverBlocks } from '../../src/shared/hover-markdown'
import { sliceSection } from '../../src/shared/sections'
import { markdownToHtml } from '../../src/shared/markdown-html'
import { rewriteLinks } from '../../src/shared/link-rewrite'

/**
 * A code fence closes on its own kind of mark, at least as long, with nothing after it, as CommonMark and the editor
 * read it (PROGRESS.md decision 238). The vault's index, the problem marks, hovers, sections, print and link
 * rewriting each had their own rule: most closed a fence on any fence line, so a four-backtick block showing a
 * ```` ``` ```` example, or a `~~~` block holding one, ended at the example's first line and read its code as
 * prose.
 */

/** A note that shows a fenced example inside a longer fence. */
const NESTED = ['````md', '```js', '#inner [[Missing]]', '```', '````', '#outer']

describe('a fence’s opening and closing lines', () => {
  it('opens on three or more backticks or tildes, with what follows as its info', () => {
    expect(fenceOpening('```js title')).toEqual({ mark: '```', info: 'js title', depth: 0 })
    expect(fenceOpening('  ~~~~ ')).toEqual({ mark: '~~~~', info: '', depth: 0 })
    expect([fenceOpening('``x'), fenceOpening('text ```'), fenceOpening('```a```')]).toEqual([null, null, null])
    expect(fenceOpening('~~~ a`b')).toEqual({ mark: '~~~', info: 'a`b', depth: 0 })
  })

  it('closes on the same character, at least as many, and nothing after', () => {
    const four = fenceOpening('````md')!
    expect(['````', ' `````  ', '```', '~~~~', '````js', 'x'].map((line) => closesFence(line, four))).toEqual([
      true, true, false, false, false, false
    ])
  })
})

describe('the readers of a note, with a fence inside a fence', () => {
  it('know which lines are prose', () => {
    expect(proseLines(NESTED)).toEqual([false, false, false, false, false, true])
    expect(proseLines(['~~~', '```', '#x', '~~~', '#y'])).toEqual([false, false, false, false, true])
    expect(proseLines(['```a```', '#t'])).toEqual([true, true])
  })

  it('index only the tags and links outside the code', () => {
    const meta = parseNote('x.md', '/v/x.md', NESTED.join('\n'), { mtimeMs: 0, birthtimeMs: 0, size: 0 }).meta
    expect([meta.tags, meta.links]).toEqual([['outer'], []])
  })

  it('mark no problem in the code', () => {
    const lookup: ProblemLookup = { note: () => null, view: () => false, isNote: () => false }
    expect(noteProblems(NESTED.join('\n'), lookup)).toEqual([])
  })

  it('show the whole block in a hover', () => {
    expect(hoverBlocks(NESTED.slice(0, 5).join('\n'))).toEqual([{ kind: 'code', lang: 'md', text: '```js\n#inner [[Missing]]\n```' }])
  })

  it('find no heading in the code', () => {
    const note = '# A\n````md\n```\n# Not\n```\n````\nafter\n# B\nend'
    expect(sliceSection(note, 'A', null)).toBe('# A\n````md\n```\n# Not\n```\n````\nafter')
  })

  it('print the whole block as code', () => {
    expect(markdownToHtml(NESTED.slice(0, 5).join('\n')).html).toBe(
      '<pre class="md-code" data-lang="md"><code>```js\n#inner [[Missing]]\n```</code></pre>'
    )
  })

  it('leave a link in the code as written when its note is renamed', () => {
    const renamed = { source: { before: 'Index.md', after: 'Index.md' }, moves: new Map([['A.md', 'B.md']]), resolve: () => 'A.md' }
    const note = '```\n```js\n[[A]]\n```\n[[A]]'
    expect(rewriteLinks(note, renamed)).toBe('```\n```js\n[[A]]\n```\n[[B]]')
  })
})

describe('a fence, for any line', () => {
  it('closes only a fence of its own character and no longer than itself', () => {
    const mark = fc.tuple(fc.constantFrom('`', '~'), fc.integer({ min: 3, max: 6 })).map(([ch, n]) => ch.repeat(n))
    fc.assert(
      fc.property(mark, mark, (open, close) => {
        const closes = closesFence(close, fenceOpening(open)!)
        expect(closes).toBe(close[0] === open[0] && close.length >= open.length)
      })
    )
  })
})

describe('fenceBodyLines', () => {
  it('takes a list item’s indent off a block written in under it, as CommonMark reads it', () => {
    expect(fenceBodyLines('  ```python', ['  print("in a list")', '  if x:', '      y()'])).toEqual([
      'print("in a list")',
      'if x:',
      '    y()'
    ])
  })

  it('takes off no more than a line has, and nothing from a block at the margin', () => {
    expect(fenceBodyLines('    ```', ['  two', '', 'none'])).toEqual(['two', '', 'none'])
    expect(fenceBodyLines('```', ['  kept'])).toEqual(['  kept'])
  })

  it('counts a tab to the next stop of four, as the indent it stands for', () => {
    expect(fenceBodyLines('\t```', ['\tcode', '    code', '\t\tnested'])).toEqual(['code', 'code', '\tnested'])
    expect(fenceBodyLines('  ```', ['\tcode'])).toEqual(['\tcode'])
  })
})

describe('fenceBodyLines, for any indent of spaces', () => {
  it('takes off up to the opening line’s indent, and never anything but leading spaces', () => {
    const text = fc.stringMatching(/^[a-z( )]{0,8}$/)
    const line = fc.tuple(fc.nat(8), text).map(([n, rest]) => ' '.repeat(n) + rest.trimStart())
    fc.assert(
      fc.property(fc.nat(6), fc.array(line, { maxLength: 6 }), (indent, lines) => {
        const body = fenceBodyLines(`${' '.repeat(indent)}\`\`\``, lines)
        body.forEach((out, i) => {
          const leading = lines[i].length - lines[i].trimStart().length
          expect(out).toBe(lines[i].slice(Math.min(indent, leading)))
        })
      })
    )
  })
})
