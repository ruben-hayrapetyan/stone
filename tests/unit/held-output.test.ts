/**
 * A block's output held until it is next drawn (PROGRESS.md decision 617, the fourth audit's figures-outputs 1). Each
 * line a program printed drew the block's whole output again, so 50,000 short lines held the window for 71 s. Output
 * now waits a moment, and whatever came meanwhile is drawn at once, exactly as it would have been line by line.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { RunChunk } from '../../src/renderer/src/editor/run-code'
import { createHeldOutput, withText } from '../../src/renderer/src/editor/held-output'

const picture: RunChunk = { stream: 'display', text: '', display: { mime: 'image/png', data: 'iVBORw0KGgo=' } }

describe('text written to a block’s output (decision 617)', () => {
  it('joins a write to the one before it on the same stream', () => {
    expect(withText([{ stream: 'out', text: '1\n' }], 'out', '2\n')).toEqual([{ stream: 'out', text: '1\n2\n' }])
  })

  it('starts a run of its own on another stream, or after a picture', () => {
    expect(withText([{ stream: 'out', text: '1\n' }], 'err', 'oops\n')).toEqual([
      { stream: 'out', text: '1\n' },
      { stream: 'err', text: 'oops\n' }
    ])
    expect(withText([picture], 'out', 'after\n')).toEqual([picture, { stream: 'out', text: 'after\n' }])
    expect(withText([], 'in', 'typed\n')).toEqual([{ stream: 'in', text: 'typed\n' }])
  })

  it('leaves the output it was given as it was', () => {
    const before: RunChunk[] = [{ stream: 'out', text: '1\n' }]
    withText(before, 'out', '2\n')
    expect(before).toEqual([{ stream: 'out', text: '1\n' }])
  })
})

describe('output held for each block until it is drawn (decision 617)', () => {
  it('hands back the same output when nothing was held for the block', () => {
    const chunks: RunChunk[] = [{ stream: 'out', text: '1\n' }]
    expect(createHeldOutput().take('Note.md@1', chunks)).toBe(chunks)
  })

  it('writes what was held after the block’s output, once', () => {
    const held = createHeldOutput()
    held.hold('Note.md@1', 'out', '2\n')
    held.hold('Note.md@1', 'out', '3\n')
    held.hold('Note.md@1', 'err', 'oops\n')
    expect(held.take('Note.md@1', [{ stream: 'out', text: '1\n' }])).toEqual([
      { stream: 'out', text: '1\n2\n3\n' },
      { stream: 'err', text: 'oops\n' }
    ])
    expect(held.take('Note.md@1', [])).toEqual([])
  })

  it('keeps each block’s output apart, and lists the blocks that have some held', () => {
    const held = createHeldOutput()
    held.hold('Note.md@1', 'out', 'one\n')
    held.hold('Note.md@2', 'out', 'two\n')
    expect(held.keys()).toEqual(['Note.md@1', 'Note.md@2'])
    expect(held.take('Note.md@2', [])).toEqual([{ stream: 'out', text: 'two\n' }])
    expect(held.keys()).toEqual(['Note.md@1'])
  })
})

describe('output held, for any writes', () => {
  const write = fc.record({ stream: fc.constantFrom('out', 'err', 'in'), text: fc.string({ minLength: 1 }) })
  const output = fc.array(write).map((writes) => writes.reduce<RunChunk[]>((all, w) => withText(all, w.stream, w.text), []))

  it('is drawn as it would have been had each write been drawn as it came', () => {
    fc.assert(
      fc.property(output, fc.array(write), fc.nat(), (before, writes, cut) => {
        const held = createHeldOutput()
        const at = writes.length === 0 ? 0 : cut % writes.length
        const first = writes.slice(0, at).reduce((all, w) => withText(all, w.stream, w.text), before)
        for (const w of writes.slice(at)) held.hold('Note.md@1', w.stream, w.text)
        const direct = writes.reduce((all, w) => withText(all, w.stream, w.text), before)
        expect(held.take('Note.md@1', first)).toEqual(direct)
      })
    )
  })
})
