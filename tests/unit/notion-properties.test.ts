/**
 * A Notion page's properties come in as Notion had them (PROGRESS.md decision 345). A value that YAML reads as
 * something else broke the frontmatter, a quoted one lost its quotes and backslashes, and the tags `Big idea, Work`
 * came in as the three tags Big, idea and Work.
 */
import fc from 'fast-check'
import matter from 'gray-matter'
import { describe, expect, it } from 'vitest'
import { notionProperty } from '../../src/main/notion-properties'

const read = (line: string | null): Record<string, unknown> => matter(`---\n${line}\n---\n`, {}).data

describe('a Notion page’s property (decision 345)', () => {
  it('is a frontmatter line, named as a key, with its value bare when YAML reads it as written', () => {
    expect(notionProperty('Status', 'In progress')).toBe('status: In progress')
    expect(notionProperty('Owner Name', 'Ann, Bo and Cy')).toBe('owner-name: Ann, Bo and Cy')
    // A date is written as a day since decision 502.
    expect(notionProperty('Due Date', 'January 5, 2026')).toBe('due-date: 2026-01-05')
  })

  it('is quoted when YAML would misread it, and keeps its quotes and backslashes', () => {
    expect(notionProperty('Owner', '@ann')).toBe("owner: '@ann'")
    expect(notionProperty('Path', 'C:\\new: x')).toBe("path: 'C:\\new: x'")
    expect(notionProperty('Quote', 'She said "go": now')).toBe(`quote: 'She said "go": now'`)
    expect(notionProperty('Count', '7')).toBe("count: '7'")
  })

  it('is left out when it is empty', () => {
    expect(notionProperty('Status', '  ')).toBeNull()
  })

  it('is a list when it is the tags, each tag whole, its spaces as dashes as an Evernote tag’s are', () => {
    expect(notionProperty('Tags', 'Big idea, Work, #urgent')).toBe("tags: [Big-idea, Work, '#urgent']")
  })
})

describe('a Notion page’s property, for any value (decision 345)', () => {
  const text = fc
    .string({ minLength: 1, maxLength: 16 })
    .filter((value) => value === value.trim() && !/^\d{4}-\d\d?-\d\d?(?:$|[Tt\s])/.test(value))

  it('reads back as written', () => {
    fc.assert(
      fc.property(text, (value) => {
        expect(read(notionProperty('Note', value)).note).toBe(value)
      })
    )
  })

  it('reads back as its tags, when it is the tags', () => {
    const tag = text.filter((value) => !value.includes(','))
    fc.assert(
      fc.property(fc.array(tag, { minLength: 1, maxLength: 4 }), (tags) => {
        const written = notionProperty('Tags', tags.join(', '))
        expect(read(written).tags).toEqual(tags.map((name) => name.replace(/\s+/g, '-')))
      })
    )
  })
})
