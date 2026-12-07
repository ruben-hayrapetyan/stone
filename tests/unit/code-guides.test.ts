import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { bracketDepths, indentLevels, indentWidth, leadingColumns } from '../../src/renderer/src/lib/code-guides'

describe('bracketDepths', () => {
  it('gives each bracket its depth, a closer the depth of its opener', () => {
    expect(bracketDepths('f(a[0], {b: (1)})', 0)).toEqual({
      marks: [
        { at: 1, depth: 0 },
        { at: 3, depth: 1 },
        { at: 5, depth: 1 },
        { at: 8, depth: 1 },
        { at: 12, depth: 2 },
        { at: 14, depth: 2 },
        { at: 15, depth: 1 },
        { at: 16, depth: 0 }
      ],
      depth: 0
    })
  })

  it('carries the depth from the line before', () => {
    expect(bracketDepths('  x)', 1)).toEqual({ marks: [{ at: 3, depth: 0 }], depth: 0 })
    expect(bracketDepths('{', 2)).toEqual({ marks: [{ at: 0, depth: 2 }], depth: 3 })
  })

  it('skips brackets inside strings, and a stray closer never goes below 0', () => {
    expect(bracketDepths('s = "(" + \'[\' + `{`', 0).marks).toEqual([])
    expect(bracketDepths('"a \\" (" )', 0).marks).toEqual([{ at: 9, depth: 0 }])
    expect(bracketDepths('))', 0)).toEqual({ marks: [{ at: 0, depth: 0 }, { at: 1, depth: 0 }], depth: 0 })
  })
})

describe('indentLevels', () => {
  it('counts indents of the tab size, a tab as one', () => {
    expect(indentLevels(['def f():', '    if x:', '        y', '\treturn'], 4)).toEqual([0, 1, 2, 1])
  })

  it('gives a blank line the smaller of the levels around it, as VS Code’s guides run through it', () => {
    expect(indentLevels(['a', '    b', '', '    c', '', 'd'], 4)).toEqual([0, 1, 1, 1, 0, 0])
  })

  it('reads two-space indents when the tab size is two', () => {
    expect(indentLevels(['a', '  b', '    c'], 2)).toEqual([0, 1, 2])
  })
})

describe('leadingColumns', () => {
  it('counts the spaces in front of a line, which is where its wrapped rows start', () => {
    expect(leadingColumns('    return value', 4)).toBe(4)
    expect(leadingColumns('no indent', 4)).toBe(0)
  })

  it('counts a tab as a full tab stop', () => {
    expect(leadingColumns('\t\tdeep', 4)).toBe(8)
    expect(leadingColumns('\t  mixed', 2)).toBe(4)
  })

  it('counts a line of nothing but spaces in full', () => {
    expect(leadingColumns('   ', 4)).toBe(3)
  })
})

describe('indentWidth', () => {
  it('reads the indent a block uses from its smallest indent', () => {
    expect(indentWidth(['def f():', '    if x:', '        y'])).toBe(4)
    expect(indentWidth(['a', '  b', '    c', '      d'])).toBe(2)
  })

  it('counts a tab-indented block as one tab of four, and a block with no indent as four', () => {
    expect(indentWidth(['a', '\tb'])).toBe(4)
    expect(indentWidth(['a', 'b', '   '])).toBe(4)
  })
})

describe('code guides, for any code', () => {
  it('keep depths at 0 or more, and levels at 0 or more', () => {
    fc.assert(
      fc.property(fc.array(fc.stringMatching(/^[ \t(){}[\]a"']{0,12}$/), { maxLength: 10 }), (lines) => {
        let depth = 0
        for (const line of lines) {
          const result = bracketDepths(line, depth)
          for (const mark of result.marks) expect(mark.depth).toBeGreaterThanOrEqual(0)
          expect(result.depth).toBeGreaterThanOrEqual(0)
          depth = result.depth
        }
        for (const level of indentLevels(lines, 4)) expect(level).toBeGreaterThanOrEqual(0)
      })
    )
  })
})
