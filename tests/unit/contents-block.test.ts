/**
 * A ```toc block lists the headings the Outline lists, named as the page shows them (PROGRESS.md decision 555, the
 * third audit's editor 17). It listed headings parked in a `%%` aside or an HTML comment, which the Outline leaves out
 * (decision 486), and named headings by their markup with its stars and underscores cut: `snakecasename` for
 * `## snake_case_name`, `Beta [[Target|linked]]`, `One %%aside%%`.
 */
import { describe, expect, it } from 'vitest'
import { contentsEntries, contentsLevels } from '../../src/renderer/src/editor/contents-block'

const names = (text: string, body = ''): string[] => contentsEntries(text, body).map((entry) => entry.text)

describe('contentsEntries', () => {
  it('leaves out a heading in a `%%` aside, an HTML comment, code or the frontmatter', () => {
    const text = [
      '---', '# In the frontmatter', '---', '```toc', '```', '', '## Kept', '', '%%', '## Parked in an aside', '%%', '',
      '<!--', '## Parked in a comment', '-->', '', '```md', '## In code', '```', '', '## Also kept'
    ].join('\n')
    expect(names(text)).toEqual(['Kept', 'Also kept'])
  })

  it('names a heading as the page shows it', () => {
    const text = [
      '## snake_case_name', '## Use `a*b`', '## Beta [[Target|linked]]', '## One %%aside%%', '## Two <!-- c -->',
      '## Three [link](https://x.org)', '## **Bold** part ^block-1'
    ].join('\n')
    expect(names(text)).toEqual(['snake_case_name', 'Use a*b', 'Beta linked', 'One', 'Two', 'Three link', 'Bold part'])
  })

  it('lists the levels the block asks for, with each heading’s line from 1', () => {
    const text = '# Title\n\n## Two\n\n### Three\n\nUnder line\n===\n'
    expect(contentsEntries(text, '')).toEqual([
      { level: 2, text: 'Two', line: 3 },
      { level: 3, text: 'Three', line: 5 }
    ])
    expect(names(text, 'levels: 1')).toEqual(['Title', 'Under line'])
    expect(names(text, 'levels: 1-2')).toEqual(['Title', 'Two', 'Under line'])
  })
})

describe('contentsLevels', () => {
  it('reads `levels: 2-3`, one level, and skips the title’s level when none is asked', () => {
    expect(contentsLevels('levels: 2-3')).toBe('2-3')
    expect(contentsLevels('level: 4')).toBe('4-4')
    expect(contentsLevels('')).toBe('2-6')
  })
})
