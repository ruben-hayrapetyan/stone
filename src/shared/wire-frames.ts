/**
 * The framing the Language Server Protocol and the Debug Adapter Protocol
 * both use: a `Content-Length` header, a blank line, and that many bytes of
 * JSON. Written by hand rather than taken from a package, as agreed for both
 * protocols; this is all of it.
 */

const encoder = new TextEncoder()
const decoder = new TextDecoder()

export function encodeFrame(message: unknown): Uint8Array {
  const body = encoder.encode(JSON.stringify(message))
  const head = encoder.encode(`Content-Length: ${body.length}\r\n\r\n`)
  const frame = new Uint8Array(head.length + body.length)
  frame.set(head)
  frame.set(body, head.length)
  return frame
}

/** Where the blank line after the headers starts, or -1 while it has not arrived. */
function headerEnd(buffer: Uint8Array): number {
  for (let i = 0; i + 3 < buffer.length; i++) {
    if (buffer[i] === 13 && buffer[i + 1] === 10 && buffer[i + 2] === 13 && buffer[i + 3] === 10) return i
  }
  return -1
}

/** Reads messages out of a byte stream that arrives in chunks of any size. */
export class FrameReader {
  private buffer = new Uint8Array(0)
  /** Frames dropped because they had no length or their body was not JSON. */
  skipped = 0

  push(chunk: Uint8Array): unknown[] {
    const joined = new Uint8Array(this.buffer.length + chunk.length)
    joined.set(this.buffer)
    joined.set(chunk, this.buffer.length)
    this.buffer = joined

    const messages: unknown[] = []
    for (let end = headerEnd(this.buffer); end >= 0; end = headerEnd(this.buffer)) {
      const length = /Content-Length:\s*(\d+)/i.exec(decoder.decode(this.buffer.slice(0, end)))
      const start = end + 4
      if (!length) {
        this.buffer = this.buffer.slice(start)
        this.skipped++
        continue
      }
      const stop = start + Number(length[1])
      if (this.buffer.length < stop) break
      const body = decoder.decode(this.buffer.slice(start, stop))
      this.buffer = this.buffer.slice(stop)
      try {
        messages.push(JSON.parse(body))
      } catch {
        this.skipped++
      }
    }
    return messages
  }
}
