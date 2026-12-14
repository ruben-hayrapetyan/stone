import fc from 'fast-check'
import { Text } from '@codemirror/state'
import { describe, expect, it } from 'vitest'
import { openingCaret, openingLine, repeatedTitle } from '../../src/renderer/src/editor/title-line'

const doc = (text: string): Text => Text.of(text.split('\n'))
const hidden = (text: string, relPath = 'Projects/Launch plan.md') => repeatedTitle(doc(text), relPath)

describe('repeatedTitle', () => {
  it('finds a first heading that says the note’s file name, and the blank lines after it', () => {
    expect(hidden('# Launch plan\n\nThe site goes live.')).toEqual({ fromLine: 1, toLine: 2 })
    expect(hidden('# Launch plan\nThe site goes live.')).toEqual({ fromLine: 1, toLine: 1 })
  })

  it('matches whatever the case and the spaces around the words', () => {
    expect(hidden('#   launch PLAN  \nBody')).toEqual({ fromLine: 1, toLine: 1 })
  })

  it('matches a heading closed with hashes', () => {
    expect(hidden('# Launch plan ##\nBody')).toEqual({ fromLine: 1, toLine: 1 })
  })

  it('looks past frontmatter for the heading', () => {
    expect(hidden('---\ntags: [web]\n---\n# Launch plan\n\nBody')).toEqual({ fromLine: 4, toLine: 5 })
  })

  it('matches a daily note’s heading by its file name or by its date as the tree shows it', () => {
    expect(hidden('# 2026-11-30\nBody', 'Journal/2026-11-30.md')).toEqual({ fromLine: 1, toLine: 1 })
    expect(hidden('# 30 Nov 2026\nBody', 'Journal/2026-11-30.md')).toEqual({ fromLine: 1, toLine: 1 })
  })

  it('leaves a heading that says something else', () => {
    expect(hidden('# Monday\nBody', 'Journal/2026-11-30.md')).toBeNull()
    expect(hidden('# Launch plans\nBody')).toBeNull()
    expect(hidden('# **Launch plan**\nBody')).toBeNull()
  })

  it('leaves a heading that is not the first line of the body', () => {
    expect(hidden('Intro\n# Launch plan\nBody')).toBeNull()
    expect(hidden('\n# Launch plan\nBody')).toBeNull()
  })

  it('leaves an empty heading, even for a note without a name', () => {
    expect(hidden('# \nBody', '')).toBeNull()
    expect(hidden('#\nBody', '.md')).toBeNull()
  })

  it('leaves a second-level heading, and a hash with no space', () => {
    expect(hidden('## Launch plan\nBody')).toBeNull()
    expect(hidden('#Launch plan\nBody')).toBeNull()
  })

  it('keeps one line to type on: a note that is only its heading hides nothing', () => {
    expect(hidden('# Launch plan')).toBeNull()
    expect(hidden('# Launch plan\n')).toEqual({ fromLine: 1, toLine: 1 })
    expect(hidden('# Launch plan\n\n\n')).toEqual({ fromLine: 1, toLine: 3 })
  })

  it('reads frontmatter that never closes as the body', () => {
    expect(hidden('---\n# Launch plan\nBody')).toBeNull()
  })

  it('finds nothing after frontmatter that ends the note', () => {
    expect(hidden('---\na: 1\n---')).toBeNull()
  })
})

describe('repeatedTitle, for a heading underlined with `=` (third audit, editor 12)', () => {
  it('finds it, its underline and the blank lines after them', () => {
    expect(repeatedTitle(doc('Readme\n======\n\nBody.'), 'Readme.md')).toEqual({ fromLine: 1, toLine: 3 })
    expect(repeatedTitle(doc('---\na: 1\n---\nReadme\n===\nBody.'), 'Readme.md')).toEqual({ fromLine: 4, toLine: 5 })
  })

  it('leaves one underlined with `-`, which is a second-level heading, and one that says something else', () => {
    expect(repeatedTitle(doc('Readme\n------\n\nBody.'), 'Readme.md')).toBeNull()
    expect(repeatedTitle(doc('Read me first\n======\n\nBody.'), 'Readme.md')).toBeNull()
  })

  it('keeps one line to type on', () => {
    expect(repeatedTitle(doc('Readme\n======'), 'Readme.md')).toBeNull()
  })

  it('opens the note below it', () => {
    expect(openingCaret('Readme\n======\n\nBody.', 'Readme.md')).toBe(15)
  })
})

describe('openingCaret', () => {
  it('starts on the first line of the body, below a heading that repeats the name', () => {
    expect(openingCaret('# Launch plan\n\nThe site', 'Projects/Launch plan.md')).toBe(15)
  })

  it('starts after frontmatter', () => {
    expect(openingCaret('---\na: 1\n---\nBody', 'Projects/Launch plan.md')).toBe(13)
  })

  it('starts after frontmatter and a repeated heading both', () => {
    expect(openingCaret('---\na: 1\n---\n# Launch plan\nBody', 'Projects/Launch plan.md')).toBe(27)
  })

  it('starts at the end of a note that is only frontmatter', () => {
    expect(openingCaret('---\na: 1\n---', 'Projects/Launch plan.md')).toBe(12)
  })

  it('starts at the top of a note whose first line is its own', () => {
    expect(openingCaret('# Monday\nBody', 'Journal/2026-11-30.md')).toBe(0)
    expect(openingCaret('', 'Notes/Empty.md')).toBe(0)
  })

  it('counts a Windows line ending as one character, as the editor does', () => {
    expect(openingCaret('# Launch plan\r\nBody', 'Projects/Launch plan.md')).toBe(14)
  })
})

describe('openingLine (third audit, canvas-views 3)', () => {
  it('is the line openingCaret is on, so a note made with frontmatter opens below it', () => {
    expect(openingLine('---\nstatus: open\n---\n\n', 'Inbox/Third.md')).toBe(3)
    expect(openingLine('---\na: 1\n---\n# Third\n\nBody', 'Inbox/Third.md')).toBe(5)
  })

  it('is the first line of a note without frontmatter', () => {
    expect(openingLine('', 'Inbox/Third.md')).toBe(0)
    expect(openingLine('Body\nMore', 'Inbox/Third.md')).toBe(0)
  })
})

describe('a repeated title, for any note', () => {
  const word = fc.constantFrom('Launch', 'plan', 'Notes', 'a', 'Zoë', '2026')
  const name = fc.array(word, { minLength: 1, maxLength: 3 }).map((w) => w.join(' '))
  const frontmatter = fc.constantFrom('', '---\ntags: [x]\n---\n', '---\n---\n')
  const blanks = fc.nat(3)
  const body = fc.constantFrom('Body', '- item', '## Next', '# Other')

  it('hides exactly the heading and the blank lines under it, and opens on the body', () => {
    fc.assert(
      fc.property(name, frontmatter, blanks, body, (title, front, k, rest) => {
        const text = `${front}# ${title}\n${'\n'.repeat(k)}${rest}`
        const relPath = `Folder/${title}.md`
        const fm = front === '' ? 0 : front.split('\n').length - 1
        expect(repeatedTitle(doc(text), relPath)).toEqual({ fromLine: fm + 1, toLine: fm + 1 + k })
        expect(text.slice(openingCaret(text, relPath))).toBe(rest)
      })
    )
  })

  it('hides nothing when the first line of the body is anything but the name as a heading', () => {
    fc.assert(
      fc.property(name, frontmatter, fc.constantFrom('Body', '## X', '# Other thing', ''), (title, front, first) => {
        const text = `${front}${first}\n# ${title}\nmore`
        expect(repeatedTitle(doc(text), `Folder/${title}.md`)).toBeNull()
        expect(openingCaret(text, `Folder/${title}.md`)).toBe(front.length)
      })
    )
  })

  it('never hides the last line, so the caret always has somewhere to go', () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom('# Name', '', '---', 'x', 'a: 1'), { maxLength: 8 }), (lines) => {
        const d = doc(lines.join('\n'))
        const found = repeatedTitle(d, 'Name.md')
        if (found) {
          expect(found.fromLine).toBeLessThanOrEqual(found.toLine)
          expect(found.toLine).toBeLessThan(d.lines)
        }
      })
    )
  })
})
