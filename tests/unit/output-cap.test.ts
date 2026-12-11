import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { HELD_BACK, OutputCap, skippedLine } from '../../src/shared/output-cap'

describe('output past the limit (decision 173)', () => {
  it('shows output below the limit as it comes', () => {
    const cap = new OutputCap(10, 4)
    expect(cap.take('out', 'abc')).toEqual({ now: 'abc', passed: false })
    expect(cap.take('err', 'def')).toEqual({ now: 'def', passed: false })
    expect(cap.finish()).toEqual({ skipped: 0, tail: [] })
  })

  it('shows up to the limit, says so there, and holds the rest back', () => {
    const cap = new OutputCap(5, 4)
    expect(cap.take('out', 'abc')).toEqual({ now: 'abc', passed: false })
    expect(cap.take('out', 'defgh')).toEqual({ now: 'de', passed: true })
    expect(cap.take('err', 'ij')).toEqual({ now: '', passed: false })
  })

  it('keeps only the last of what was held back, and how much went', () => {
    const cap = new OutputCap(2, 4)
    cap.take('out', 'ab')
    cap.take('out', 'cdef')
    cap.take('err', 'gh')
    expect(cap.finish()).toEqual({
      skipped: 2,
      tail: [
        { stream: 'out', text: 'ef' },
        { stream: 'err', text: 'gh' }
      ]
    })
  })

  it('drops a held piece whole when the later ones fill the tail', () => {
    const cap = new OutputCap(0, 3)
    cap.take('err', 'xy')
    cap.take('out', 'abcd')
    expect(cap.finish()).toEqual({ skipped: 3, tail: [{ stream: 'out', text: 'bcd' }] })
  })

  it('passes the limit on the piece that reaches it exactly', () => {
    const cap = new OutputCap(3, 3)
    expect(cap.take('out', 'abc')).toEqual({ now: 'abc', passed: true })
    expect(cap.finish()).toEqual({ skipped: 0, tail: [] })
  })

  it('says how much was skipped in the unit that reads best', () => {
    expect(skippedLine(1)).toBe('\n… 1 character of output skipped …\n')
    expect(skippedLine(512)).toBe('\n… 512 characters of output skipped …\n')
    expect(skippedLine(250_400)).toBe('\n… 250 kB of output skipped …\n')
    expect(skippedLine(3_200_000)).toBe('\n… 3.2 MB of output skipped …\n')
    expect(HELD_BACK).toMatch(/400 kB/)
  })
})

describe('OutputCap, for any output', () => {
  it('shows the head up to the limit, keeps the tail, and accounts for every character', () => {
    const piece = fc.record({ stream: fc.constantFrom('out' as const, 'err' as const), text: fc.string({ maxLength: 12 }) })
    fc.assert(
      fc.property(fc.nat(30), fc.integer({ min: 1, max: 20 }), fc.array(piece), (limit, tail, pieces) => {
        const cap = new OutputCap(limit, tail)
        let now = ''
        for (const { stream, text } of pieces) now += cap.take(stream, text).now
        const all = pieces.map((p) => p.text).join('')
        const end = cap.finish()
        const kept = end.tail.map((p) => p.text).join('')
        expect(now).toBe(all.slice(0, limit))
        expect(kept.length).toBeLessThanOrEqual(tail)
        expect(now.length + end.skipped + kept.length).toBe(all.length)
        expect(all.endsWith(kept)).toBe(true)
      })
    )
  })
})
