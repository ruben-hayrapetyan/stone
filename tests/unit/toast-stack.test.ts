import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { stackToasts, staysUntilDismissed } from '../../src/renderer/src/lib/toast-stack'

type Tone = 'info' | 'success' | 'error'
const toast = (id: number, tone: Tone): { id: number; tone: Tone } => ({ id, tone })
const ids = (list: { id: number }[]): number[] => list.map((t) => t.id)

describe('staysUntilDismissed', () => {
  it('keeps an error until it is dismissed, and lets the rest expire', () => {
    expect(staysUntilDismissed('error')).toBe(true)
    expect(staysUntilDismissed('info')).toBe(false)
    expect(staysUntilDismissed('success')).toBe(false)
  })
})

describe('stackToasts', () => {
  it('adds a toast to the end while there is room', () => {
    expect(ids(stackToasts([toast(1, 'info')], toast(2, 'success'), 4))).toEqual([1, 2])
  })

  it('makes room by dropping the oldest toast that is not an error, so a success never pushes an error out', () => {
    const shown = [toast(1, 'error'), toast(2, 'info'), toast(3, 'success'), toast(4, 'error')]
    expect(ids(stackToasts(shown, toast(5, 'success'), 4))).toEqual([1, 3, 4, 5])
  })

  it('drops the oldest error only when everything shown is an error', () => {
    const shown = [toast(1, 'error'), toast(2, 'error'), toast(3, 'error'), toast(4, 'error')]
    expect(ids(stackToasts(shown, toast(5, 'error'), 4))).toEqual([2, 3, 4, 5])
  })

  it('drops the new toast itself rather than an error, when it is not one and the stack is all errors', () => {
    const shown = [toast(1, 'error'), toast(2, 'error')]
    expect(ids(stackToasts(shown, toast(3, 'success'), 2))).toEqual([1, 2])
  })
})

describe('stackToasts, for any toasts', () => {
  it('never shows more than the limit, and never loses an error to a toast that is not one', () => {
    const tone = fc.constantFrom<Tone>('info', 'success', 'error')
    fc.assert(
      fc.property(fc.array(tone, { maxLength: 20 }), fc.integer({ min: 1, max: 5 }), (tones, max) => {
        let shown: { id: number; tone: Tone }[] = []
        tones.forEach((next, index) => {
          const before = shown
          shown = stackToasts(shown, toast(index, next), max)
          expect(shown.length).toBeLessThanOrEqual(max)
          if (next !== 'error') for (const kept of before.filter((t) => t.tone === 'error')) expect(shown).toContain(kept)
        })
      })
    )
  })
})
