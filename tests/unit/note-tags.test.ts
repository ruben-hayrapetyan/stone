/**
 * The tags a note's frontmatter gives, and renaming a tag in a note's text (PROGRESS.md decision 215). Renaming
 * `garden` rewrote the word anywhere in the frontmatter, `summary: plan the garden` included, and `#garden` inside
 * code; a frontmatter entry written `"#three"` counted as a tag `#three`, apart from the text's `#three`.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { parseNote } from '../../src/main/vault/parse'
import { countTags, frontmatterTags, isWithinTag, renameTagIn } from '../../src/shared/note-tags'

const stat = { mtimeMs: 0, birthtimeMs: 0, size: 0 }
const tagsOf = (raw: string): string[] => [...parseNote('x.md', '/v/x.md', raw, stat).meta.tags].sort()
const rename = (raw: string): string => renameTagIn(raw, 'garden', 'yard')

describe('frontmatterTags (decision 215)', () => {
  it('reads a list and a comma string alike, without a leading #', () => {
    expect(frontmatterTags(['#three', 'four/five', ' six '])).toEqual(['three', 'four/five', 'six'])
    expect(frontmatterTags('one, #two')).toEqual(['one', 'two'])
  })

  it('passes over empty entries, and anything that is neither a list nor a string', () => {
    expect(frontmatterTags([null, '', '#', 7])).toEqual(['7'])
    expect(frontmatterTags(undefined)).toEqual([])
    expect(frontmatterTags({ garden: true })).toEqual([])
  })

  it('makes a frontmatter tag written with # the same tag as in the text', () => {
    expect(tagsOf('---\ntags:\n  - "#three"\n---\n\nAlso #three.\n')).toEqual(['three'])
  })
})

describe('renameTagIn: the text (decision 215)', () => {
  it('renames the tag and the tags nested under it', () => {
    expect(rename('About #garden and #garden/tools.\n#garden\n')).toBe('About #yard and #yard/tools.\n#yard\n')
  })

  it('leaves longer tags, plain words and a # inside a word alone', () => {
    const text = 'The garden, #gardening, #garden-tools, #garden_x and a#garden.\n'
    expect(rename(text)).toBe(text)
  })

  it('leaves code blocks and comments alone, as their tags do not count', () => {
    const text = '```css\n#garden { color: green }\n```\n%%\n#garden parked\n%%\nKeep %%#garden%% and #garden.\n'
    expect(rename(text)).toBe(
      '```css\n#garden { color: green }\n```\n%%\n#garden parked\n%%\nKeep %%#garden%% and #yard.\n'
    )
  })

  it('leaves inline code alone (decision 216)', () => {
    expect(rename('Style `div #garden` and #garden.')).toBe('Style `div #garden` and #yard.')
  })

  it('takes the new name as written, $ and all', () => {
    expect(renameTagIn('Spent #garden.', 'garden', 'cost$1')).toBe('Spent #cost$1.')
  })
})

describe('renameTagIn: the frontmatter (decision 215)', () => {
  it('renames the entries of the tags list and nothing else there', () => {
    const raw =
      '---\ntitle: garden\nsummary: plan the garden, then dig\ntags: [garden, "#garden/tools", garden party]\n---\n\nText.\n'
    expect(rename(raw)).toBe(
      '---\ntitle: garden\nsummary: plan the garden, then dig\ntags: [yard, "#yard/tools", garden party]\n---\n\nText.\n'
    )
  })

  it('renames a list written one entry a line, and stops where the list does', () => {
    const raw = "---\ntags:\n  - 'garden'\n- garden/beds\n  - other\nnotes:\n  - garden\n---\n"
    expect(rename(raw)).toBe("---\ntags:\n  - 'yard'\n- yard/beds\n  - other\nnotes:\n  - garden\n---\n")
  })

  it('renames a comma string', () => {
    expect(rename('---\ntags: other, garden\n---\n')).toBe('---\ntags: other, yard\n---\n')
  })

  it('reads a note with no frontmatter as all text', () => {
    expect(rename('---\n#garden\n')).toBe('---\n#yard\n')
  })
})

describe('a tag in a script with combining marks (decision 277)', () => {
  it('is read whole, a vowel sign and all', () => {
    expect(tagsOf('#हिन्दी and #ह\n')).toEqual(['ह', 'हिन्दी'])
    expect(tagsOf('#cafe\u0301\n')).toEqual(['cafe\u0301'])
  })

  it('is renamed whole, and a shorter tag it begins with is not renamed inside it', () => {
    expect(renameTagIn('#हिन्दी and #ह\n', 'हिन्दी', 'hindi')).toBe('#hindi and #ह\n')
    expect(renameTagIn('#हिन्दी and #ह\n', 'ह', 'x')).toBe('#हिन्दी and #x\n')
  })
})

describe('renameTagIn, for any note made of these pieces (decision 215)', () => {
  const pieces = fc.constantFrom(
    '#garden', '#garden/tools', '#gardening', 'garden', 'a#garden', 'Text.', '- [ ] water #garden',
    '\n```\n#garden\n```\n', '%%#garden%%', '\n%%\n#garden\n%%\n', '\n', '#other', '`x #garden`'
  )
  const entries = fc.array(fc.constantFrom('garden', '"#garden"', 'garden/beds', 'garden party', 'other'), {
    maxLength: 3
  })
  const notes = fc
    .tuple(fc.option(entries), fc.array(pieces, { maxLength: 12 }))
    .map(([tags, body]) => {
      const front = tags ? `---\nsummary: the garden\ntags: [${tags.join(', ')}]\n---\n` : ''
      return front + body.join(' ')
    })
  const renamed = (tag: string): string => (tag === 'garden' || tag.startsWith('garden/') ? `yard${tag.slice(6)}` : tag)

  it('renames exactly the tags the note counts', () => {
    fc.assert(
      fc.property(notes, (raw) => {
        expect(tagsOf(rename(raw))).toEqual([...new Set(tagsOf(raw).map(renamed))].sort())
      })
    )
  })

  it('changes nothing else: renaming it back gives the note as it was', () => {
    fc.assert(
      fc.property(notes, (raw) => {
        expect(renameTagIn(rename(raw), 'yard', 'garden')).toBe(raw)
      })
    )
  })
})

describe('a number after # (decision 364)', () => {
  it('is no tag, as in Obsidian: an issue, a rank or a year', () => {
    expect(tagsOf('Fixed in #123, ranked #1, filed in #2024/12 and #٢٠٢٤.\n')).toEqual([])
  })

  it('is part of a tag that has a letter, a mark, a dash or an underscore in it', () => {
    expect(tagsOf('#y2024 #1st #2024-review #v1/2 #_1 #2024/q1\n')).toEqual([
      '1st', '2024-review', '2024/q1', '_1', 'v1/2', 'y2024'
    ])
  })
})

describe('a number after #, for any number (decision 364)', () => {
  it('is no tag alone, and a tag with a letter after it', () => {
    const number = fc.stringMatching(/^[0-9][0-9/]{0,6}$/)
    fc.assert(
      fc.property(number, (digits) => {
        expect(tagsOf(`a #${digits} b\n`)).toEqual([])
        expect(tagsOf(`a #${digits}x b\n`)).toEqual([`${digits}x`])
      })
    )
  })
})

describe('a tag takes in the tags nested under it (decision 366)', () => {
  it('holds itself and the tags under it, and not a tag it only begins', () => {
    const tags = ['proj', 'proj/alpha', 'proj/alpha/one', 'project', 'pro', 'alpha']
    expect(tags.map((tag) => isWithinTag(tag, 'proj'))).toEqual([true, true, true, false, false, false])
  })

  it('counts a note toward every tag its tags are nested under, once a note', () => {
    expect(countTags([['proj/alpha'], ['proj', 'proj/beta/one'], ['home']])).toEqual([
      { tag: 'proj', count: 2 },
      { tag: 'home', count: 1 },
      { tag: 'proj/alpha', count: 1 },
      { tag: 'proj/beta', count: 1 },
      { tag: 'proj/beta/one', count: 1 }
    ])
  })

  it('counts no group that is a number, which is no tag of its own (decision 364)', () => {
    expect(countTags([['2024/q1', 'y/2024/q2']])).toEqual([
      { tag: '2024/q1', count: 1 },
      { tag: 'y', count: 1 },
      { tag: 'y/2024', count: 1 },
      { tag: 'y/2024/q2', count: 1 }
    ])
  })
})
