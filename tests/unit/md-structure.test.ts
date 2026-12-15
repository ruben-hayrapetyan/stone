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

/**
 * Sticky scroll asks on every keystroke. Each line above the top searched every
 * code block for one holding it, so the time grew with the lines above times
 * the blocks in the note (PROGRESS.md decision 128).
 */
describe('stickyLines in a long note', () => {
  /** The search it made, kept as the answer it must agree with. */
  function oldStickyLines(doc: string[], top: number): Array<{ line: number; text: string; level: number }> {
    const spans = fenceSpans(doc)
    const inCode = (line: number) => spans.find((span) => line > span.start && line <= span.end)
    const chain: Array<{ line: number; text: string; level: number }> = []
    for (let line = 0; line < top; line++) {
      const heading = inCode(line) || spans.some((span) => span.start === line) ? null : /^(#{1,6})\s+(.*\S)\s*$/.exec(doc[line])
      if (!heading) continue
      const level = heading[1].length
      while (chain.length > 0 && chain[chain.length - 1].level >= level) chain.pop()
      chain.push({ line, text: heading[2], level })
    }
    const block = inCode(top)
    if (block) chain.push({ line: block.start, text: doc[block.start].trim(), level: 0 })
    return chain
  }

  it('answers near the end of 100,000 lines and 10,000 code blocks in well under a second', () => {
    const doc = Array.from({ length: 100_000 }, (_, i) => (i % 10 === 0 ? '```' : i % 10 === 5 ? `## Part ${i}` : 'code or prose'))
    // The old search took 0.7 s here on a Mac, each time; this one takes about 11 ms. One run on a busy machine took
    // 464 ms while debian ran the UI gate beside the check (decision 505), so the fastest of five is timed.
    const times = Array.from({ length: 5 }, () => {
      const started = performance.now()
      stickyLines(doc, 99_985)
      return performance.now() - started
    })
    expect(Math.min(...times)).toBeLessThan(350)
    const rows = stickyLines(doc, 99_985)
    expect(rows).toEqual([
      { line: 99_975, text: 'Part 99975', level: 2 },
      { line: 99_980, text: '```', level: 0 }
    ])
  })

  it('pins what the old search pinned, for any note and any top line', () => {
    const line = fc.constantFrom('# A', '## B', '### C', 'text', '```', '~~~', '````', '  ```', '- item', '')
    fc.assert(
      fc.property(fc.array(line, { minLength: 1, maxLength: 40 }), fc.nat(), (doc, at) => {
        const top = at % doc.length
        expect(stickyLines(doc, top)).toEqual(oldStickyLines(doc, top))
      }),
      { numRuns: 500 }
    )
  })
})

/**
 * Sticky scroll asks again at every scroll and every change of the page's height, of lines it read once: reading
 * them all each time took 17 ms in 60,000 lines (PROGRESS.md decision 656).
 */
describe('stickyLines, asked again of the same lines (decision 656)', () => {
  it('reads them once, however often it is asked', () => {
    const doc = Array.from({ length: 1000 }, (_, i) => (i % 100 === 0 ? `## Part ${i}` : i === 550 ? '```' : 'prose'))
    let reads = 0
    const counted = new Proxy(doc, {
      get(target, key, receiver) {
        if (typeof key === 'string' && /^\d+$/.test(key)) reads++
        return Reflect.get(target, key, receiver)
      }
    })
    expect(stickyLines(counted, 450)).toEqual([{ line: 400, text: 'Part 400', level: 2 }])
    reads = 0
    expect(stickyLines(counted, 350)).toEqual([{ line: 300, text: 'Part 300', level: 2 }])
    expect(stickyLines(counted, 950)).toEqual([
      { line: 500, text: 'Part 500', level: 2 },
      { line: 550, text: '```', level: 0 }
    ])
    expect(reads).toBeLessThan(5)
  })
})
