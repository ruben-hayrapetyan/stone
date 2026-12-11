/**
 * Output a block prints past the limit (decision 173). It was dropped from there on while the program ran on, so
 * the end, which is usually the part wanted, never showed. Past the limit only the last part is kept, in memory
 * of a fixed size, and it shows once the program has ended, after a line saying how much was skipped.
 */

export type Stream = 'out' | 'err'

export interface Piece {
  stream: Stream
  text: string
}

/** Characters shown as they come; past this a runaway loop would fill memory, and the note shows a tail anyway. */
export const OUTPUT_LIMIT = 400_000
/** Characters of what comes after the limit kept for the end. */
export const OUTPUT_TAIL = 100_000

export const HELD_BACK = '\nOutput passed 400 kB. The program runs on, and the last 100 kB it prints show when it ends.\n'

function sizeText(chars: number): string {
  if (chars < 1000) return chars === 1 ? '1 character' : `${chars} characters`
  if (chars < 1_000_000) return `${Math.round(chars / 1000)} kB`
  return `${(chars / 1_000_000).toFixed(1)} MB`
}

export function skippedLine(chars: number): string {
  return `\n… ${sizeText(chars)} of output skipped …\n`
}

export class OutputCap {
  private shown = 0
  private held: Piece[] = []
  private heldChars = 0
  private skipped = 0

  constructor(
    private readonly limit = OUTPUT_LIMIT,
    private readonly tail = OUTPUT_TAIL
  ) {}

  /** What of this output shows now, and whether it is the piece that reached the limit. */
  take(stream: Stream, text: string): { now: string; passed: boolean } {
    const room = this.limit - this.shown
    if (room <= 0) {
      this.hold({ stream, text })
      return { now: '', passed: false }
    }
    if (text.length < room) {
      this.shown += text.length
      return { now: text, passed: false }
    }
    this.shown = this.limit
    this.hold({ stream, text: text.slice(room) })
    return { now: text.slice(0, room), passed: true }
  }

  /** The end of what was held back, and how much went before it, once the program has ended. */
  finish(): { skipped: number; tail: Piece[] } {
    const end = { skipped: this.skipped, tail: this.held }
    this.held = []
    this.heldChars = 0
    this.skipped = 0
    return end
  }

  private hold(piece: Piece): void {
    if (!piece.text) return
    this.held.push(piece)
    this.heldChars += piece.text.length
    while (this.heldChars > this.tail) {
      const first = this.held[0]
      const excess = this.heldChars - this.tail
      if (first.text.length <= excess) {
        this.held.shift()
        this.heldChars -= first.text.length
        this.skipped += first.text.length
      } else {
        this.held[0] = { ...first, text: first.text.slice(excess) }
        this.heldChars -= excess
        this.skipped += excess
      }
    }
  }
}
