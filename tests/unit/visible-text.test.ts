/**
 * A line as links and tags see it: asides and inline code blanked, columns kept (PROGRESS.md decision 216).
 * The vault's index read `[[links]]` and `#tags` inside inline code, which the note shows as code. A `%%` inside
 * inline code opened an aside that hid the prose after the code (decision 235).
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { parseNote } from '../../src/main/vault/parse'
import { inlineCommentSpans } from '../../src/renderer/src/editor/line-facts'
import { visibleText, withoutAsides } from '../../src/shared/visible-text'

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

describe('a code span (decision 244)', () => {
  it('closes only on a run of ticks as long as the one that opened it, as CommonMark and the editor read it', () => {
    expect(visibleText('` a ``` b ` c')).toBe('            c')
    expect(visibleText('`` a ` b `` c')).toBe('            c')
  })

  it('is not opened by a run that nothing closes, and the line goes on after that run', () => {
    expect(visibleText('``a` b`')).toBe('``a    ')
    expect(visibleText('a ``` b')).toBe('a ``` b')
  })
})

describe('withoutAsides (decision 241)', () => {
  it('cuts the asides out of a line and keeps a %% inside inline code, which is code', () => {
    expect(withoutAsides('a %%note%% b')).toBe('a  b')
    expect(withoutAsides('Type `%%` then `%%` here %%gone%%.')).toBe('Type `%%` then `%%` here .')
    expect(withoutAsides('a %%`b`%% c')).toBe('a  c')
    expect(withoutAsides('no asides')).toBe('no asides')
  })

  it('keeps a task, a heading and a block id whole when their code holds %%', () => {
    const raw = '## The `%%` and `%%` marks\n\n- [ ] Escape `%%` as `\\%%`\n\nWrite `%%` twice, `%%`. ^esc\n'
    const parsed = parseNote('x.md', '/v/x.md', raw, stat)
    expect(parsed.meta.headings.map((h) => h.text)).toEqual(['The `%%` and `%%` marks'])
    expect(parsed.tasks.map((t) => t.text)).toEqual(['Escape `%%` as `\\%%`'])
    expect(parsed.meta.blocks).toEqual([{ id: 'esc', line: 4, text: 'Write `%%` twice, `%%`.' }])
  })
})

describe('withoutAsides, for any line (decision 241)', () => {
  it('cuts out exactly what the editor dims as asides', () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[a-z `%]{0,30}$/), (line) => {
        let kept = ''
        let from = 0
        for (const [start, end] of inlineCommentSpans(line)) {
          kept += line.slice(from, start)
          from = end
        }
        expect(withoutAsides(line)).toBe(kept + line.slice(from))
      })
    )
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
