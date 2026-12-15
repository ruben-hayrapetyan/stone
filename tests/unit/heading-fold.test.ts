import fc from 'fast-check'
import { describe, expect, it, vi } from 'vitest'
import { Text } from '@codemirror/state'
import { headingFolds, headingLevel } from '../../src/renderer/src/editor/heading-fold'

const doc = (...lines: string[]): Text => Text.of(lines)

describe('headingLevel', () => {
  it('is the number of marks, from # to ######', () => {
    expect(headingLevel('# Top')).toBe(1)
    expect(headingLevel('### Three')).toBe(3)
    expect(headingLevel('###### Six')).toBe(6)
    expect(headingLevel('   ## Indented three spaces')).toBe(2)
  })

  it('is 0 for a line that is not a heading', () => {
    expect(headingLevel('Words')).toBe(0)
    expect(headingLevel('####### Seven marks')).toBe(0)
    expect(headingLevel('#tag')).toBe(0)
    expect(headingLevel('    # Code, by its four spaces')).toBe(0)
    expect(headingLevel('')).toBe(0)
  })
})

describe('headingFolds', () => {
  it('is true with words under the heading', () => {
    expect(headingFolds(doc('# Top', 'Words'), 1, 1)).toBe(true)
  })

  it('is true with a deeper heading under it, or a blank line', () => {
    expect(headingFolds(doc('## Two', '### Three'), 1, 2)).toBe(true)
    expect(headingFolds(doc('## Two', '', '## Next'), 1, 2)).toBe(true)
  })

  it('is false with a heading as high or higher straight under it', () => {
    expect(headingFolds(doc('## Two', '## Next'), 1, 2)).toBe(false)
    expect(headingFolds(doc('## Two', '# Top'), 1, 2)).toBe(false)
  })

  it('is false on the note’s last line', () => {
    expect(headingFolds(doc('Words', '# Last'), 2, 1)).toBe(false)
  })

  it('reads only the line under the heading, in a note of 100,000 lines', () => {
    const long = doc('# Top', ...Array.from({ length: 100_000 }, (_, n) => `Line ${n}`))
    const line = vi.spyOn(long, 'line')
    expect(headingFolds(long, 1, 1)).toBe(true)
    expect(line.mock.calls.length).toBeLessThanOrEqual(2)
  })
})

describe('headingFolds, for any note', () => {
  const lineOf = fc.oneof(
    fc.constantFrom('', 'Words', '#tag', '    # code'),
    fc.integer({ min: 1, max: 7 }).map((marks) => `${'#'.repeat(marks)} Heading`)
  )

  it('is whether a line comes before the next heading as high, as the section’s end is found', () => {
    fc.assert(
      fc.property(fc.array(lineOf, { minLength: 1, maxLength: 12 }), (lines) => {
        const text = doc(...lines)
        lines.forEach((line, i) => {
          const level = headingLevel(line)
          if (level === 0) return
          let end = lines.length
          for (let n = i + 1; n < lines.length; n++) {
            const next = headingLevel(lines[n])
            if (next > 0 && next <= level) {
              end = n
              break
            }
          }
          expect(headingFolds(text, i + 1, level)).toBe(end > i + 1)
        })
      })
    )
  })
})
