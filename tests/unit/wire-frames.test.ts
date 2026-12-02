import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { FrameReader, encodeFrame } from '../../src/shared/wire-frames'

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text)
const text = (data: Uint8Array): string => new TextDecoder().decode(data)

describe('encodeFrame', () => {
  it('puts the body’s length in bytes in front of it, as LSP and DAP read it', () => {
    expect(text(encodeFrame({ id: 1 }))).toBe('Content-Length: 8\r\n\r\n{"id":1}')
    expect(text(encodeFrame({ s: 'é' }))).toBe('Content-Length: 10\r\n\r\n{"s":"é"}')
  })
})

describe('FrameReader', () => {
  it('reads one message, or several in one chunk', () => {
    const reader = new FrameReader()
    expect(reader.push(encodeFrame({ a: 1 }))).toEqual([{ a: 1 }])
    const two = new Uint8Array([...encodeFrame({ b: 2 }), ...encodeFrame({ c: 3 })])
    expect(reader.push(two)).toEqual([{ b: 2 }, { c: 3 }])
  })

  it('waits for the rest of a message split anywhere, the header included', () => {
    const reader = new FrameReader()
    const frame = encodeFrame({ word: 'naïve' })
    expect(reader.push(frame.slice(0, 7))).toEqual([])
    expect(reader.push(frame.slice(7, 30))).toEqual([])
    expect(reader.push(frame.slice(30))).toEqual([{ word: 'naïve' }])
  })

  it('reads past other headers, and skips a body that is not JSON or a header with no length', () => {
    const reader = new FrameReader()
    const typed = bytes('Content-Type: application/vscode-jsonrpc\r\nContent-Length: 2\r\n\r\n{}')
    expect(reader.push(typed)).toEqual([{}])
    expect(reader.push(bytes('Content-Length: 3\r\n\r\nnot'))).toEqual([])
    expect(reader.push(bytes('X-Nothing: 1\r\n\r\n'))).toEqual([])
    expect(reader.push(encodeFrame({ after: true }))).toEqual([{ after: true }])
    expect(reader.skipped).toBe(2)
  })
})

describe('FrameReader, for any messages cut into any chunks', () => {
  it('gives back every message, in order', () => {
    const message = fc.dictionary(fc.string({ maxLength: 4 }), fc.oneof(fc.string(), fc.integer(), fc.boolean()), { maxKeys: 3 })
    fc.assert(
      fc.property(fc.array(message, { minLength: 1, maxLength: 6 }), fc.array(fc.integer({ min: 1, max: 40 }), { maxLength: 20 }), (messages, cuts) => {
        const all = new Uint8Array(messages.flatMap((m) => [...encodeFrame(m)]))
        const reader = new FrameReader()
        const read: unknown[] = []
        let at = 0
        for (const size of [...cuts, all.length]) {
          read.push(...reader.push(all.slice(at, at + size)))
          at += size
          if (at >= all.length) break
        }
        expect(read).toEqual(messages)
      })
    )
  })
})
