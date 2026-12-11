import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { overwriteReturns } from '../../src/shared/terminal-text'

describe('overwriteReturns', () => {
  it('shows a progress line as its last state, as a terminal does (decision 167)', () => {
    expect(overwriteReturns('10%\r20%\r30%')).toBe('30%')
    expect(overwriteReturns('working\r10%\r100%\ndone\n')).toBe('100%ing\ndone\n')
  })

  it('writes over the start of the line only, keeping what a shorter write leaves', () => {
    expect(overwriteReturns('abcdef\rXY')).toBe('XYcdef')
  })

  it('leaves Windows line endings and text without returns as they are', () => {
    expect(overwriteReturns('one\r\ntwo\r\n')).toBe('one\r\ntwo\r\n')
    expect(overwriteReturns('plain\ntext')).toBe('plain\ntext')
  })
})

describe('overwriteReturns, for any lines', () => {
  const part = fc.string({ maxLength: 8 }).filter((text) => !/[\r\n]/.test(text))

  it('keeps each line as long as its longest write, and ends it with its last', () => {
    // The last write is not empty: a line ending in a return is a Windows line ending.
    const line = fc.array(part, { minLength: 1, maxLength: 4 }).filter((writes) => writes.at(-1) !== '')
    fc.assert(
      fc.property(fc.array(line, { maxLength: 4 }), (lines) => {
        const shown = overwriteReturns(lines.map((writes) => writes.join('\r')).join('\n')).split('\n')
        lines.forEach((writes, i) => {
          expect(shown[i].length).toBe(Math.max(...writes.map((write) => write.length)))
          expect(shown[i].startsWith(writes.at(-1)!)).toBe(true)
        })
      })
    )
  })
})
