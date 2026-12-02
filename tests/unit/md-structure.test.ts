import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { fenceEnd, fenceSpans, stickyLines } from '../../src/renderer/src/lib/md-structure'

const lines = (text: string): string[] => text.split('\n')

describe('fenceSpans', () => {
  it('finds each code block from its opening line to its closing one, counted from 0', () => {
    expect(fenceSpans(lines('a\n```py\nx\n```\nb\n~~~\ny\n~~~'))).toEqual([
      { start: 1, end: 3 },
      { start: 5, end: 7 }
    ])
  })

  it('closes a block only with the same kind of fence, at least as long', () => {
    expect(fenceSpans(lines('````\n```\n~~~\n````'))).toEqual([{ start: 0, end: 3 }])
  })

  it('runs a block left open to the end of the note', () => {
    expect(fenceSpans(lines('```\nx\ny'))).toEqual([{ start: 0, end: 2 }])
  })
})

describe('fenceEnd', () => {
  it('is the closing line of the block opened on a line, and null on other lines', () => {
    const text = lines('```\nx\n```\nplain')
    expect(fenceEnd(text, 0)).toBe(2)
    expect(fenceEnd(text, 1)).toBeNull()
    expect(fenceEnd(text, 3)).toBeNull()
  })
})

describe('stickyLines', () => {
  const doc = lines('# Guide\nintro\n## Setup\n### Linux\nstep\n```sh\nmake\nmake install\n```\n## Use\nmore')

  it('pins the headings above the top line, outermost first', () => {
    expect(stickyLines(doc, 4)).toEqual([
      { line: 0, text: 'Guide', level: 1 },
      { line: 2, text: 'Setup', level: 2 },
      { line: 3, text: 'Linux', level: 3 }
    ])
  })

  it('drops headings a later one of the same or higher level replaced', () => {
    expect(stickyLines(doc, 10)).toEqual([
      { line: 0, text: 'Guide', level: 1 },
      { line: 9, text: 'Use', level: 2 }
    ])
  })

  it('adds the opening line of the code block the top line is in', () => {
    expect(stickyLines(doc, 7).at(-1)).toEqual({ line: 5, text: '```sh', level: 0 })
  })

  it('pins nothing at the top of the note, or for a heading that is itself at the top', () => {
    expect(stickyLines(doc, 0)).toEqual([])
    expect(stickyLines(doc, 2)).toEqual([{ line: 0, text: 'Guide', level: 1 }])
  })

  it('ignores lines that only look like headings inside code', () => {
    expect(stickyLines(lines('```\n# not\n```\nafter'), 3)).toEqual([])
  })
})

describe('md structure, for any note', () => {
  const line = fc.constantFrom('# A', '## B', '### C', 'text', '```', '~~~', '- item', '')
  it('pins headings in rising level, each above the top line, and never a line inside code', () => {
    fc.assert(
      fc.property(fc.array(line, { minLength: 1, maxLength: 30 }), fc.nat(), (doc, at) => {
        const top = at % doc.length
        const pinned = stickyLines(doc, top)
        const spans = fenceSpans(doc)
        const headings = pinned.filter((p) => p.level > 0)
        headings.forEach((h, i) => {
          expect(h.line).toBeLessThan(top)
          if (i > 0) expect(h.level).toBeGreaterThan(headings[i - 1].level)
          expect(spans.some((s) => h.line > s.start && h.line <= s.end)).toBe(false)
        })
        for (const span of spans) expect(span.end).toBeGreaterThanOrEqual(span.start)
      })
    )
  })
})
