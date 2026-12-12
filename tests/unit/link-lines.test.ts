import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { parseNote } from '../../src/main/vault/parse'
import { linkLines } from '../../src/shared/link-lines'

const toSite = (name: string): boolean => ['site', 'work/site'].includes(name.toLowerCase())

describe('linkLines', () => {
  it('finds each line that links to the note, counted from 0, trimmed', () => {
    const text = '# Plan\n\n  - see [[Site]] today\nnothing here\nAnd [[Work/Site#Part|the site]].'
    expect(linkLines(text, toSite)).toEqual([
      { line: 2, text: '- see [[Site]] today' },
      { line: 4, text: 'And [[Work/Site#Part|the site]].' }
    ])
  })

  it('takes a link in a table to the note named before its escaped pipe, in the index too (decision 262)', () => {
    const stat = { mtimeMs: 0, birthtimeMs: 0, size: 0 }
    const meta = parseNote('T.md', '/v/T.md', '| [[Site\\|the site]] | ![[Work/Site#Part\\|part]] |\n', stat).meta
    expect([...meta.links, ...meta.embeds]).toEqual(['Site', 'Work/Site'])
  })

  it('finds a link in a table, whose label follows an escaped pipe (decision 262)', () => {
    expect(linkLines('| Note | Why |\n| --- | --- |\n| [[Site\\|the site]] | goals |', toSite)).toEqual([
      { line: 2, text: '| [[Site\\|the site]] | goals |' }
    ])
  })

  it('counts embeds and markdown links, decoding the path and dropping .md and the anchor', () => {
    expect(linkLines('![[Site]]\n[t](Work/Site.md#x)\n[u](My%20Site.md)', (n) => toSite(n) || n === 'My Site')).toEqual([
      { line: 0, text: '![[Site]]' },
      { line: 1, text: '[t](Work/Site.md#x)' },
      { line: 2, text: '[u](My%20Site.md)' }
    ])
  })

  it('lists a line once however many links it has', () => {
    expect(linkLines('[[Site]] and [[Site]]', toSite)).toHaveLength(1)
  })

  it('skips links to other notes, web links, and links inside code', () => {
    const text = '[[Other]]\n[w](https://x.com/Site.md)\n`[[Site]]`\n```\n[[Site]]\n```\n[b](bad%zz.md)'
    expect(linkLines(text, toSite)).toEqual([])
  })

  it('reads code and asides as the index does, so it never shows a line whose link does not count (decision 245)', () => {
    expect(linkLines('~~~\n```\n[[Site]]\n~~~\nSee [[Site]]', toSite)).toEqual([{ line: 4, text: 'See [[Site]]' }])
    expect(linkLines('%%\n[[Site]]\n%%\na %%[[Site]]%% b\nSee [[Site]]', toSite)).toEqual([{ line: 4, text: 'See [[Site]]' }])
    expect(linkLines('`` [[Site]] ` `` and\n` [[Site]] ``` `\nSee [[Site]]', toSite)).toEqual([{ line: 2, text: 'See [[Site]]' }])
  })

  it('shortens a long line around the link', () => {
    const long = `${'a'.repeat(150)} [[Site]] ${'b'.repeat(150)}`
    const [found] = linkLines(long, toSite)
    expect(found.text.length).toBeLessThanOrEqual(162)
    expect(found.text).toContain('[[Site]]')
    expect(found.text.startsWith('…')).toBe(true)
    expect(found.text.endsWith('…')).toBe(true)
  })

  it('marks only the end it cut, for a link near either end of a long line', () => {
    const [first] = linkLines(`[[Site]] ${'b'.repeat(300)}`, toSite)
    expect(first.text.startsWith('[[Site]]')).toBe(true)
    expect(first.text.endsWith('…')).toBe(true)
    const [last] = linkLines(`${'a'.repeat(300)} [[Site]]`, toSite)
    expect(last.text.startsWith('…')).toBe(true)
    expect(last.text.endsWith('[[Site]]')).toBe(true)
  })
})

describe('linkLines, for any text around a link', () => {
  it('finds the line with the link and only that one', () => {
    fc.assert(
      fc.property(fc.array(fc.stringMatching(/^[a-z .,]{0,30}$/), { minLength: 1, maxLength: 8 }), fc.nat(), (lines, at) => {
        const where = at % lines.length
        const text = lines.map((line, i) => (i === where ? `${line} [[Site]]` : line)).join('\n')
        expect(linkLines(text, toSite).map((l) => l.line)).toEqual([where])
      })
    )
  })
})

describe('linkLines, for any note of code, asides and links (decision 245)', () => {
  const stat = { mtimeMs: 0, birthtimeMs: 0, size: 0 }
  const line = fc.constantFrom('See [[Site]]', '`[[Site]]`', '%%[[Site]]%%', '```', '~~~', '````', '%%', 'text', '`` [[Site]] ` ``', '` x ``` [[Site]] `')

  it('finds a line exactly when the index counts the link', () => {
    fc.assert(
      fc.property(fc.array(line, { maxLength: 12 }), (lines) => {
        const text = lines.join('\n')
        const counted = parseNote('n.md', '/v/n.md', text, stat).meta.links.includes('Site')
        expect(linkLines(text, toSite).length > 0).toBe(counted)
      })
    )
  })
})
