import fc from 'fast-check'
import { Text } from '@codemirror/state'
import { describe, expect, it } from 'vitest'
import { stepOntoFence } from '../../src/renderer/src/lib/fence-landing'

const doc = Text.of(['Some prose before.', '```python', 'def greet(name):', '    return name', '```', 'After.'])
const fences = new Set([2])
const start = (n: number): number => doc.line(n).from

describe('stepOntoFence', () => {
  it('keeps the column when moving up from the code onto the fence drawn as its header', () => {
    expect(stepOntoFence(doc, start(3) + 6, start(2), fences)).toBe(start(2) + 6)
  })

  it('keeps the column when moving down from the line above onto the fence', () => {
    expect(stepOntoFence(doc, start(1) + 4, start(2) + 9, fences)).toBe(start(2) + 4)
  })

  it('stops at the end of a fence line shorter than the column', () => {
    expect(stepOntoFence(doc, start(1) + 15, start(2), fences)).toBe(start(2) + 9)
  })

  it('leaves a move that lands anywhere else to the editor', () => {
    expect(stepOntoFence(doc, start(4) + 6, start(3) + 6, fences)).toBeNull()
    expect(stepOntoFence(doc, start(6), start(5), fences)).toBeNull()
  })

  it('leaves a move that crossed more than one line, as a wrapped line’s may', () => {
    expect(stepOntoFence(doc, start(4) + 2, start(2), fences)).toBeNull()
  })
})

describe('stepOntoFence, for any column', () => {
  it('lands on the fence line, at the column moved from or its end', () => {
    fc.assert(
      fc.property(fc.nat(30), fc.boolean(), (column, fromAbove) => {
        const from = fromAbove ? doc.line(1) : doc.line(3)
        const head = from.from + Math.min(column, from.length)
        const landed = stepOntoFence(doc, head, start(2), fences)
        expect(landed).toBe(start(2) + Math.min(head - from.from, doc.line(2).length))
      })
    )
  })
})
