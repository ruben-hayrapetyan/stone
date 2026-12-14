/**
 * A Notion page's properties come in as Notion had them (PROGRESS.md decision 345). A value that YAML reads as
 * something else broke the frontmatter, a quoted one lost its quotes and backslashes, and the tags `Big idea, Work`
 * came in as the three tags Big, idea and Work.
 */
import fc from 'fast-check'
import matter from 'gray-matter'
import { describe, expect, it } from 'vitest'
import { notionProperty, notionPropertyLine } from '../../src/main/notion-properties'
import { listFrontmatterKeys } from '../../src/shared/frontmatter'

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

  it('is named by a key YAML reads plain, so the frontmatter parses and the panel lists it (third audit, import 4)', () => {
    expect(notionProperty('% Complete', '50%')).toBe('complete: 50%')
    expect(notionProperty('# Guests', '4')).toBe("guests: '4'")
    expect(notionProperty('@Owner', 'Ann')).toBe('owner: Ann')
    expect(notionProperty('[Draft] Ready?', 'Yes')).toBe("draft-ready?: 'Yes'")
    expect(notionProperty('Time: Start', '9')).toBe("time-start: '9'")
    expect(notionProperty('%', 'Half')).toBe('property: Half')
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

  it('is a key that parses and that the panel lists, for any name', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 16 }), (name) => {
        const line = notionProperty(name, 'Value')!
        const key = line.slice(0, line.indexOf(': '))
        // YAML reads some keys as other values, `1` or `null`, so the value is found by itself.
        expect(Object.values(read(line))).toEqual(['Value'])
        expect(listFrontmatterKeys(`---\n${line}\n---\n`)).toEqual([key])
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

describe('notionPropertyLine (third audit, import 9)', () => {
  it('reads a name with a question mark, brackets, an accent, a full stop or a slash', () => {
    expect(notionPropertyLine('Done?: Yes')).toEqual({ name: 'Done?', value: 'Yes' })
    expect(notionPropertyLine('Estimate (h): 3')).toEqual({ name: 'Estimate (h)', value: '3' })
    expect(notionPropertyLine('Créé le: December 1, 2026')).toEqual({ name: 'Créé le', value: 'December 1, 2026' })
    expect(notionPropertyLine('No.: 4')).toEqual({ name: 'No.', value: '4' })
    expect(notionPropertyLine('Owner/Team: Ann Lee')).toEqual({ name: 'Owner/Team', value: 'Ann Lee' })
    expect(notionPropertyLine('% Complete: 50%')).toEqual({ name: '% Complete', value: '50%' })
  })

  it('reads one with no value, and the value’s own colons', () => {
    expect(notionPropertyLine('Tags:')).toEqual({ name: 'Tags', value: '' })
    expect(notionPropertyLine('Link: https://example.org/a')).toEqual({ name: 'Link', value: 'https://example.org/a' })
  })

  it('reads no property from a line that starts the body', () => {
    const body = ['https://example.org', '- Item: one', '# Heading: two', '> Quote: three', '| a: b |', ' Lead: x']
    for (const line of body) {
      expect(notionPropertyLine(line), line).toBeNull()
    }
  })
})
