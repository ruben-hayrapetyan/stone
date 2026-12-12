/**
 * A canvas arrow has a head at each end its file asks for, as JSON Canvas writes it: `"toEnd": "none"` is a plain
 * line and `"fromEnd": "arrow"` points both ways (PROGRESS.md decision 319). Every arrow pointed at its end alone, so
 * a line drawn to link two cards read as a direction, and a two-way arrow as one-way.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { arrowEnds } from '../../src/renderer/src/lib/canvas-edges'
import type { CanvasEdge } from '../../src/shared/types'

const edge = (ends: Partial<CanvasEdge>): CanvasEdge => ({ id: 'e', fromNode: 'a', toNode: 'b', ...ends })

describe('the heads of a canvas arrow (decision 319)', () => {
  it('point at its end alone when the file says nothing', () => {
    expect(arrowEnds(edge({}))).toEqual({ start: false, end: true })
  })

  it('are as the file asks', () => {
    expect(arrowEnds(edge({ toEnd: 'none' }))).toEqual({ start: false, end: false })
    expect(arrowEnds(edge({ fromEnd: 'arrow' }))).toEqual({ start: true, end: true })
    expect(arrowEnds(edge({ fromEnd: 'arrow', toEnd: 'none' }))).toEqual({ start: true, end: false })
  })
})

describe('the heads of a canvas arrow, for any ends (decision 319)', () => {
  const end = fc.constantFrom<CanvasEdge['toEnd']>('none', 'arrow', undefined)

  it('are where the file puts an arrow, or the end by default', () => {
    fc.assert(
      fc.property(end, end, (fromEnd, toEnd) => {
        expect(arrowEnds(edge({ fromEnd, toEnd }))).toEqual({ start: fromEnd === 'arrow', end: (toEnd ?? 'arrow') === 'arrow' })
      })
    )
  })
})
