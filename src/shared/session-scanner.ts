import { anchorOf, couldBeAnchor } from './jshell-places'

/**
 * Reading a notebook session's output streams, which its driver closes after each block with a marker line
 * (decision 152): what came before the marker is the block's, and the marker says how it ended.
 */

/**
 * Splits a stream into the block it belongs to.
 *
 * The marker is a whole line, so output is read a line at a time; the tail of a
 * chunk that stops mid-line is held back only when it could still turn into a
 * marker, so that a program printing a progress line without a newline is not
 * held up until it prints one.
 *
 * The newline in front of a marker is the protocol's, and bash, which buffers its output by line, can send it in a
 * chunk of its own; so a chunk's last newline is held until the next shows whether a marker follows it
 * (decision 163).
 *
 * `settle` passes the held newline on at once, for when something else is about to be shown, a line typed for the
 * block or what it wrote to its error stream: the block is still running then, so the newline is its own, and held,
 * it landed after them, as `line 3alpha` and `tick 5Traceback` (third audit, files-search 11). The error stream's
 * reader is settled the same way before ordinary output is shown, or `to stderr` ran into `to stdout` (decision 685).
 */
export type Scanner = ((text: string) => void) & { settle: () => void }

export function scanner(
  nonce: string,
  emit: (text: string) => void,
  done: (status: string | null) => void,
  asks: () => void = () => {},
  listens: () => void = () => {},
  anchors?: (id: number) => void
): Scanner {
  let buf = ''
  let owed = false

  const isMarker = (line: string): boolean => line === nonce || line.startsWith(`${nonce} `)
  // Python's driver asks for each line `input()` reads; a shell's says once that the block has its input open.
  const signalOf = (line: string): (() => void) | null =>
    line === `${nonce}:INPUT` ? asks : line === `${nonce}:LISTEN` ? listens : null

  const feed = (text: string): void => {
    buf += text
    let out = owed ? '\n' : ''
    owed = false

    for (let nl = buf.indexOf('\n'); nl !== -1; nl = buf.indexOf('\n')) {
      const line = buf.slice(0, nl)
      buf = buf.slice(nl + 1)
      const anchor = anchors ? anchorOf(line, nonce) : null
      if (anchor !== null) {
        // jshell's echo of the anchor in front of the block (decision 649): its number is Stone's, not the block's.
        anchors?.(anchor)
        continue
      }
      const signal = signalOf(line)
      if (signal) {
        // Said with a newline in front, as the end marker is; that newline is the protocol's.
        if (out.endsWith('\n')) out = out.slice(0, -1)
        if (out) emit(out)
        out = ''
        signal()
        continue
      }
      if (!isMarker(line)) {
        out += `${line}\n`
        continue
      }
      // The marker is written with a newline in front of it, so that it starts
      // a line whether or not the block's last write ended one. That newline is
      // the protocol's, not the block's, and giving it back leaves the output
      // exactly as the block printed it.
      if (out.endsWith('\n')) out = out.slice(0, -1)
      if (out) emit(out)
      out = ''
      done(line.slice(nonce.length).trim() || null)
    }

    // A partial line that cannot become the marker is the block's own output,
    // and waiting for its newline would make a prompt or a progress bar look
    // like nothing happening.
    if (buf && !nonce.startsWith(buf) && !buf.startsWith(nonce) && !(anchors && couldBeAnchor(buf, nonce))) {
      out += buf
      buf = ''
    }
    // Held only once what comes before it is passed on: passing it on can settle the other stream, which settles this
    // one, and a newline held already went out ahead of the text it ends (decision 685).
    const owes = out.endsWith('\n')
    if (owes) out = out.slice(0, -1)
    if (out) emit(out)
    owed = owes
  }

  const settle = (): void => {
    if (!owed) return
    owed = false
    emit('\n')
  }
  return Object.assign(feed, { settle })
}
