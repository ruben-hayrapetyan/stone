/**
 * A line as links and tags see it: asides and inline code blanked, columns kept (PROGRESS.md decision 216).
 * The vault's index read `[[links]]` and `#tags` inside inline code, which the note shows as code. A `%%` inside
 * inline code opened an aside that hid the prose after the code (decision 235).
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { parseNote } from '../../src/main/vault/parse'
import { visibleText } from '../../src/shared/visible-text'

const stat = { mtimeMs: 0, birthtimeMs: 0, size: 0 }
const meta = (raw: string) => parseNote('x.md', '/v/x.md', raw, stat).meta

describe('visibleText (decision 216)', () => {
  it('blanks asides and inline code, keeping every column', () => {
    expect(visibleText('a %%note%% b `code` c ``x`` d')).toBe('a          b        c       d')
  })

  it('leaves a lone backtick and an open aside as they are', () => {
    expect(visibleText('a ` b %% c')).toBe('a ` b %% c')
  })
})

describe('a %% inside inline code (decision 235)', () => {
  it('is code, not the start of an aside, as the editor and the exporter read it', () => {
    expect(visibleText('`Second%%`a Second`%%')).toBe('          a Second`%%')
    expect(visibleText('`a%%` b %%c%% d')).toBe('      b       d')
    expect(visibleText('a %%`b`%% c')).toBe('a         c')
  })

  it('lets the links and tags after the code count', () => {
    const note = meta('Type `%%` then [[Plan]] and #real, or `%%`.\n')
    expect([note.links, note.tags]).toEqual([['Plan'], ['real']])
  })
})

describe('visibleText, for any line (decision 216)', () => {
  it('keeps the length, and every character it keeps is where it was', () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[a-z `%#[\]]{0,30}$/), (line) => {
        const visible = visibleText(line)
        expect(visible).toHaveLength(line.length)
        for (let i = 0; i < line.length; i++) expect([line[i], ' ']).toContain(visible[i])
      })
    )
  })
})

describe('a note’s links and tags inside inline code (decision 216)', () => {
  it('count for nothing, as the note shows them as code', () => {
    const note = meta('Write `[[Tgt]]`, `![[pic.png]]`, `[t](Plan.md)` and `div #main`, then [[Real]] #real.\n')
    expect(note.links).toEqual(['Real'])
    expect(note.embeds).toEqual([])
    expect(note.tags).toEqual(['real'])
  })

  it('count for nothing on a task line either', () => {
    expect(meta('- [ ] run `x #y` for #z\n').tags).toEqual(['z'])
  })
})
