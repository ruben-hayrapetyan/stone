import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { freeWindowSlot } from '../../src/main/window-slots'

describe('freeWindowSlot', () => {
  it('gives the first window number 1', () => {
    expect(freeWindowSlot(new Set())).toBe(1)
  })

  it('gives a second window open at the same time the next number', () => {
    expect(freeWindowSlot(new Set([1]))).toBe(2)
  })

  it('gives a window reopened after the first was closed the first one’s number back, and with it its storage', () => {
    expect(freeWindowSlot(new Set([2]))).toBe(1)
  })

  it('fills the lowest gap left by a closed window', () => {
    expect(freeWindowSlot(new Set([1, 2, 4]))).toBe(3)
  })
})

describe('freeWindowSlot, for any windows open', () => {
  it('gives the lowest positive number no open window holds', () => {
    fc.assert(
      fc.property(fc.uniqueArray(fc.integer({ min: 1, max: 20 }), { maxLength: 20 }), (open) => {
        const slot = freeWindowSlot(new Set(open))
        expect(slot).toBeGreaterThanOrEqual(1)
        expect(open).not.toContain(slot)
        for (let lower = 1; lower < slot; lower++) expect(open).toContain(lower)
      })
    )
  })
})
