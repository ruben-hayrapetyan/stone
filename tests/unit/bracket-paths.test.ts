/**
 * A link whose path holds brackets, as other apps and Stone before decision 198 write it:
 * `[t](Site%20(2).md)`, `![pic](/Attachments/pic%20(1).png)`. CommonMark reads balanced brackets as part of
 * the path; Stone's readers stopped at the first `)`, so the link pointed at `Site%20(2` (PROGRESS.md
 * decision 199). One test for each reader outside the editor; `tests/ui/bracket-paths.test.ts` covers the
 * editor's.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { parseNote } from '../../src/main/vault/parse'
import { withEmbedWidth } from '../../src/shared/attachments'
import { linkLines } from '../../src/shared/link-lines'
import { rewriteLinks } from '../../src/shared/link-rewrite'
import { markdownToHtml } from '../../src/shared/markdown-html'

const stat = { mtimeMs: 0, birthtimeMs: 0, size: 0 }

describe('a link with brackets in its path (decision 199)', () => {
  it('is indexed as a link to that note', () => {
    expect(parseNote('From.md', '/v/From.md', 'See [t](Work/Site%20(2).md#part) and [u](Plan.md).\n', stat).meta.links.sort()).toEqual([
      'Plan',
      'Work/Site (2)'
    ])
  })

  it('is listed among the lines that link to the note', () => {
    expect(linkLines('[t](Site%20(2).md)\n[u](Work/Site%20(2).md#x)', (name) => name === 'Site (2)' || name === 'Work/Site (2)')).toEqual([
      { line: 0, text: '[t](Site%20(2).md)' },
      { line: 1, text: '[u](Work/Site%20(2).md#x)' }
    ])
  })

  it('follows the note when it is renamed', () => {
    const renamed = {
      source: { before: 'Index.md', after: 'Index.md' },
      moves: new Map([['Work/Site (2).md', 'Work/Site (3).md']]),
      resolve: (name: string) => (name.toLowerCase() === 'work/site (2)' ? 'Work/Site (2).md' : null)
    }
    expect(rewriteLinks('See [t](Work/Site%20(2).md).', renamed)).toBe('See [t](Work/Site%20%283%29.md).')
  })

  it('keeps its picture when the picture is resized', () => {
    expect(withEmbedWidth('![pic](/Attachments/pic%20(1).png)', 300)).toBe('![pic|300](/Attachments/pic%20(1).png)')
  })

  it('exports as the picture or the link it is', () => {
    expect(markdownToHtml('![pic](/A/pic%20(1).png)').html).toContain('<img alt="pic" src="/A/pic%20(1).png" />')
    expect(markdownToHtml('See ![pic](/A/pic%20(1).png) here.').html).toContain('See <img alt="pic" src="/A/pic%20(1).png" /> here.')
    expect(markdownToHtml('Go to [w](https://e.org/Stone_(rock)) now.').html).toContain('<a href="https://e.org/Stone_(rock)">w</a> now.')
  })

  it('still ends at the bracket that closes it', () => {
    expect(markdownToHtml('([w](https://e.org/a)) and [v](https://e.org/b)').html).toContain(
      '(<a href="https://e.org/a">w</a>) and <a href="https://e.org/b">v</a>'
    )
  })
})

describe('a link with brackets in its path, for any name with a number in brackets', () => {
  it('is listed as a link to that note', () => {
    const name = fc
      .tuple(fc.stringMatching(/^[A-Za-z][A-Za-z ]{0,10}$/), fc.nat(99))
      .map(([word, n]) => `${word.trim() || 'Note'} (${n})`)
    fc.assert(
      fc.property(name, (note) => {
        expect(linkLines(`[t](${note.replace(/ /g, '%20')}.md)`, (target) => target === note)).toHaveLength(1)
      })
    )
  })
})
