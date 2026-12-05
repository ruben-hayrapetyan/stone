import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { contrastRatio, over, parseColor } from '@shared/contrast'

describe('parseColor', () => {
  it('reads the hex and rgb forms the stylesheets use', () => {
    expect(parseColor('#fff')).toEqual({ r: 255, g: 255, b: 255, a: 1 })
    expect(parseColor('#2383E2')).toEqual({ r: 35, g: 131, b: 226, a: 1 })
    expect(parseColor('#00000080')).toEqual({ r: 0, g: 0, b: 0, a: 128 / 255 })
    expect(parseColor('rgb(55 53 47 / 16%)')).toEqual({ r: 55, g: 53, b: 47, a: 0.16 })
    expect(parseColor('rgb(255 255 255 / 0.5)')).toEqual({ r: 255, g: 255, b: 255, a: 0.5 })
    expect(parseColor('rgba(10, 20, 30, 0.25)')).toEqual({ r: 10, g: 20, b: 30, a: 0.25 })
    expect(parseColor(' rgb(1, 2, 3) ')).toEqual({ r: 1, g: 2, b: 3, a: 1 })
    expect(parseColor('transparent')).toEqual({ r: 0, g: 0, b: 0, a: 0 })
  })

  it('reads nothing it cannot be sure of', () => {
    expect(parseColor('var(--text)')).toBeNull()
    expect(parseColor('#12')).toBeNull()
    expect(parseColor('rgb(1 2)')).toBeNull()
    expect(parseColor('red')).toBeNull()
  })
})

describe('over', () => {
  it('mixes a see-through colour into what is under it', () => {
    expect(over({ r: 255, g: 255, b: 255, a: 0.5 }, { r: 0, g: 0, b: 0, a: 1 })).toEqual({ r: 127.5, g: 127.5, b: 127.5, a: 1 })
    expect(over({ r: 9, g: 9, b: 9, a: 1 }, { r: 0, g: 0, b: 0, a: 1 })).toEqual({ r: 9, g: 9, b: 9, a: 1 })
  })
})

describe('contrastRatio', () => {
  it('gives WCAG’s figures: 21 for black on white, 1 for a colour on itself', () => {
    expect(contrastRatio('#000', '#fff')).toBeCloseTo(21, 5)
    expect(contrastRatio('#2383e2', '#2383e2')).toBeCloseTo(1, 5)
    expect(contrastRatio('#777', '#fff')).toBeCloseTo(4.48, 2)
  })

  it('reads see-through text as it lands on the ground under it', () => {
    expect(contrastRatio('rgb(255 255 255 / 0%)', '#000')).toBeCloseTo(1, 5)
    expect(contrastRatio('rgb(255 255 255 / 81%)', '#191919')).toBeGreaterThan(9)
  })

  it('cannot judge a colour it cannot read, so says 0', () => {
    expect(contrastRatio('var(--x)', '#fff')).toBe(0)
    expect(contrastRatio('#fff', 'nope')).toBe(0)
  })
})

describe('contrast, for any two colours', () => {
  const hex = fc.integer({ min: 0, max: 0xffffff }).map((n) => `#${n.toString(16).padStart(6, '0')}`)

  it('is the same either way round, and between 1 and 21', () => {
    fc.assert(
      fc.property(hex, hex, (a, b) => {
        const ratio = contrastRatio(a, b)
        expect(ratio).toBeCloseTo(contrastRatio(b, a), 9)
        expect(ratio).toBeGreaterThanOrEqual(1 - 1e-9)
        expect(ratio).toBeLessThanOrEqual(21 + 1e-9)
      })
    )
  })
})
