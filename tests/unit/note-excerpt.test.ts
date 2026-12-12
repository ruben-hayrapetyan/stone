import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { headingNamesNote, noteExcerpt, withoutTitleHeading } from '../../src/shared/note-excerpt'
import { parseNote } from '../../src/main/vault/parse'

const excerpt = (body: string, relPath = 'Projects/Launch plan.md'): string => noteExcerpt(body, relPath)

describe('noteExcerpt', () => {
  it('leaves out a first heading that only repeats the note’s name', () => {
    expect(excerpt('# Launch plan\n\nThe site goes live.')).toBe('The site goes live.')
  })

  it('keeps a first heading that says something else, as text', () => {
    expect(excerpt('# Things to try\n\nBody')).toBe('Things to try Body')
  })

  it('keeps a heading with the note’s name that is not the first line', () => {
    expect(excerpt('Intro\n# Launch plan\nBody')).toBe('Intro Launch plan Body')
  })

  it('looks past frontmatter for the heading', () => {
    expect(excerpt('---\ntags: [a]\n---\n# Launch plan\nBody')).toBe('Body')
  })

  it('drops frontmatter and code, and the marks of headings, emphasis, quotes and tasks', () => {
    expect(excerpt('---\na: 1\n---\n## Part\n**bold** _it_ `code` ~~gone~~\n> quote\n```js\nx()\n```\n- [ ] task\n- [x] done', 'Other.md')).toBe(
      'Part bold it code gone quote task done'
    )
  })

  it('keeps the symbols that are the text’s own, not markup (decision 180)', () => {
    expect(excerpt('Speed > 3, a -> b, 2 * 3 * 4 and my_var_name.', 'Other.md')).toBe('Speed > 3, a -> b, 2 * 3 * 4 and my_var_name.')
  })

  it('takes the marks off nested quotes at the start of a line', () => {
    expect(excerpt('> said\n>> and > more', 'Other.md')).toBe('said and > more')
  })

  it('leaves out comments, as the note leaves them unsaid (decision 180)', () => {
    expect(excerpt('Before <!-- hidden\nlines --> after %%secret%% end', 'Other.md')).toBe('Before after end')
    expect(excerpt('Kept <!-- never closed', 'Other.md')).toBe('Kept')
  })

  it('reads links as their text', () => {
    expect(excerpt('See [[Target]], [[Target|alias]], ![[Pic.png]], [site](https://x.org) and ![img](a.png).', 'Other.md')).toBe(
      'See Target, alias, Pic.png, site and img.'
    )
  })

  it('keeps 220 characters at most', () => {
    expect(excerpt('word '.repeat(100), 'Other.md')).toHaveLength(220)
  })

  it('is empty for an empty note, or one that is only its title', () => {
    expect(excerpt('')).toBe('')
    expect(excerpt('# Launch plan\n')).toBe('')
  })
})

describe('an underscore inside a word in any alphabet (decision 280)', () => {
  it('is kept in the excerpt and in the title from the heading', () => {
    expect(excerpt('Файл мой_файл_тест здесь.', 'Other.md')).toBe('Файл мой_файл_тест здесь.')
    expect(parseNote('x.md', '/v/x.md', '# мой_файл_тест\n', { mtimeMs: 0, birthtimeMs: 0, size: 0 }).meta.title).toBe('мой_файл_тест')
  })
})

describe('code in an excerpt (decision 242)', () => {
  it('leaves out every code block the note shows, ~~~ and longer fences too', () => {
    expect(excerpt('Intro\n~~~py\nsecret()\n~~~\nafter', 'Other.md')).toBe('Intro after')
    expect(excerpt('Intro\n````md\n```js\nx()\n```\n````\nafter', 'Other.md')).toBe('Intro after')
  })

  it('keeps a code span whole, whatever comment mark or markup it holds', () => {
    expect(excerpt('Use `%%` to hide a line. Then more.', 'Other.md')).toBe('Use %% to hide a line. Then more.')
    expect(excerpt('Use `<!--` to open one. Then more.', 'Other.md')).toBe('Use <!-- to open one. Then more.')
    expect(excerpt('Call `__init__` or `a*b*c`, and ``x `y` z``.', 'Other.md')).toBe('Call __init__ or a*b*c, and x `y` z.')
  })

  it('still leaves out an aside that holds code, and keeps an aside left open as text, as the note shows it', () => {
    expect(excerpt('a %%`b`%% c', 'Other.md')).toBe('a c')
    expect(excerpt('a %% b\nc %% d', 'Other.md')).toBe('a %% b c %% d')
  })
})

describe('code in an excerpt, for any line (decision 242)', () => {
  it('keeps the text of every code span', () => {
    const word = fc.constantFrom('alpha', 'beta', 'Gamma')
    const code = fc.constantFrom('%%', '<!--', '-->', '__x__', '*y*', '%%z%%', '[[n]]').map((text) => `\`${text}\``)
    fc.assert(
      fc.property(fc.array(fc.oneof(word, code), { minLength: 1, maxLength: 8 }), (parts) => {
        expect(noteExcerpt(parts.join(' '), 'Other.md')).toBe(parts.map((part) => part.replaceAll('`', '')).join(' '))
      })
    )
  })
})

describe('headingNamesNote', () => {
  it('matches the name whatever the case and spacing', () => {
    expect(headingNamesNote('  launch   PLAN ', 'Launch plan')).toBe(true)
  })

  it('does not match other words, or an empty heading', () => {
    expect(headingNamesNote('Launch plans', 'Launch plan')).toBe(false)
    expect(headingNamesNote('  ', '')).toBe(false)
  })

  it('reads the heading without its asides, as the note shows it (decision 250)', () => {
    expect(headingNamesNote('Launch plan %%draft%%', 'Launch plan')).toBe(true)
    expect(headingNamesNote('%%Launch plan%%', 'Launch plan')).toBe(false)
    expect(withoutTitleHeading('# Plan %%draft%%\nBody\n', 'Plan')).toBe('Body\n')
    expect(excerpt('# Launch plan %%v2%%\n\nThe goals.')).toBe('The goals.')
  })

  it('leaves out of an export the heading a title was taken from, marks and links off (decision 259)', () => {
    expect(withoutTitleHeading('# **Launch** plan\nBody\n', 'Launch plan')).toBe('Body\n')
    expect(withoutTitleHeading('# [[Plan|Launch plan]] ^top\nBody\n', 'Launch plan')).toBe('Body\n')
    expect(withoutTitleHeading('# %%draft%%\nBody\n', '')).toBe('# %%draft%%\nBody\n')
  })

  it('still counts a heading in other marks as saying something else, for the editor (decision 32)', () => {
    expect(headingNamesNote('**Launch plan**', 'Launch plan')).toBe(false)
  })
})

describe('withoutTitleHeading, for a page that prints the title above the note (decision 208)', () => {
  it('leaves out a first heading that only says the title', () => {
    expect(withoutTitleHeading('# Long\n\n## Part 1\n\nText.\n', 'Long')).toBe('\n## Part 1\n\nText.\n')
  })

  it('looks past blank lines and keeps the frontmatter', () => {
    expect(withoutTitleHeading('---\ntags: [a]\n---\n\n#  long  #\nText.\n', 'Long')).toBe('---\ntags: [a]\n---\nText.\n')
  })

  it('keeps a first heading that says something else', () => {
    const note = '# Launch plan\n\nText.\n'
    expect(withoutTitleHeading(note, 'Q3 roadmap')).toBe(note)
  })

  it('keeps a heading with the title that is not the first line, or not a top heading', () => {
    expect(withoutTitleHeading('Intro.\n\n# Long\n', 'Long')).toBe('Intro.\n\n# Long\n')
    expect(withoutTitleHeading('## Long\n\nText.\n', 'Long')).toBe('## Long\n\nText.\n')
  })

  it('keeps a block that only looks like frontmatter further down', () => {
    expect(withoutTitleHeading('Text.\n---\n# Long\n---\n', 'Long')).toBe('Text.\n---\n# Long\n---\n')
  })
})

describe('noteExcerpt, for any note', () => {
  const word = fc.constantFrom('alpha', 'beta', 'Gamma', 'd3lta')
  const words = fc.array(word, { minLength: 1, maxLength: 6 }).map((w) => w.join(' '))

  it('never starts with the name when the note begins with it as a heading, and keeps the body', () => {
    fc.assert(
      fc.property(words, words, (name, body) => {
        expect(noteExcerpt(`# ${name}\n\n${body}\n`, `Folder/${name}.md`)).toBe(body)
      })
    )
  })

  it('prints a note that begins with its title as a heading without that line, and keeps the rest', () => {
    fc.assert(
      fc.property(words, words, (title, body) => {
        expect(withoutTitleHeading(`# ${title}\n${body}\n`, title)).toBe(`${body}\n`)
        expect(withoutTitleHeading(`${body}\n`, title)).toBe(`${body}\n`)
      })
    )
  })

  it('is plain text of at most 220 characters, whatever the markdown', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 400 }), (body) => {
        const out = noteExcerpt(body, 'Any.md')
        expect(out.length).toBeLessThanOrEqual(220)
        expect(out).toBe(out.trim())
        expect(out).not.toMatch(/\s{2}/)
      })
    )
  })
})

describe('the frontmatter an excerpt leaves out (decision 261)', () => {
  const stat = { mtimeMs: 0, birthtimeMs: 0, size: 0 }

  it('is the block the index reads, not text up to the first three dashes', () => {
    expect(excerpt('---\nsummary: Q1 --- Q2\n---\nBody text')).toBe('Body text')
  })

  it('leaves the note a rule that opens its text, and the paragraph after it', () => {
    const meta = parseNote('Note.md', '/v/Note.md', '---\ntitle: A\n---\n---\nIntro text.\n---\nMore.\n', stat).meta
    expect(meta.excerpt).toContain('Intro text.')
  })
})
