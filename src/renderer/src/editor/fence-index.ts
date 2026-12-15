import { StateField, type ChangeSet, type Text } from '@codemirror/state'
import { closesFence, fenceOpening } from '@shared/fences'

export interface Fence {
  lang: string
  start: number
  /** 0 while the fence is still open at the end of the document. */
  end: number
}

/** A fenced region, with the mark that opened it and how deep in quotes: only that mark, as deep, closes it. */
interface Region extends Fence {
  mark: string
  depth: number
}

/** A fence line, at the margin or in a quote (decision 664). */
export const FENCE_RE = /^[ \t]*(?:>[ \t]*)*(```|~~~)\s*(\S*)/
/**
 * `$$` alone on a line, which opens and closes display maths the way ``` does,
 * so that maths hides its own markup and skips the inline passes like code.
 */
export const MATH_FENCE_RE = /^\s*\$\$\s*$/

/**
 * The fenced regions of one version of a note, in order. Lines are answered by
 * binary search, so asking about every line on screen stays cheap in a note of
 * forty thousand lines.
 */
export class FenceIndex {
  constructor(
    readonly regions: readonly Region[],
    /** How many lines the note had, which an edit's line shift is measured against. */
    readonly lines: number
  ) {}

  /**
   * The region line `n` belongs to. An unclosed fence's opening line belongs to
   * none: until something closes it, it reads as the text it is.
   */
  get(n: number): Fence | undefined {
    const region = this.regions[this.lastStartingBy(n)]
    if (region === undefined) return undefined
    if (region.end === 0) return n > region.start ? region : undefined
    return n <= region.end ? region : undefined
  }

  has(n: number): boolean {
    return this.get(n) !== undefined
  }

  /** Whether line `n` is in a fenced region, its fence lines included, or opens one left open to the end. */
  inBlock(n: number): boolean {
    const region = this.regions[this.lastStartingBy(n)]
    return region !== undefined && (region.end === 0 || n <= region.end)
  }

  /** Whether a scan reaching line `n` would be outside every fence. */
  outsideBefore(n: number): boolean {
    const region = this.regions[this.lastStartingBy(n - 1)]
    return region === undefined || (region.end !== 0 && region.end < n)
  }

  /** Where the scan restarts for an edit on line `n`: the start of the region holding it, or the line. */
  restartFor(n: number): number {
    const region = this.regions[this.lastStartingBy(n)]
    if (region !== undefined && (region.end === 0 || region.end >= n)) return region.start
    return n
  }

  /** The position of the first region starting at or after line `n`. */
  firstStartingFrom(n: number): number {
    return this.lastStartingBy(n - 1) + 1
  }

  /** The position of the last region starting at or before line `n`, or -1. */
  private lastStartingBy(n: number): number {
    let low = 0
    let high = this.regions.length
    while (low < high) {
      const middle = (low + high) >> 1
      if (this.regions[middle].start <= n) low = middle + 1
      else high = middle
    }
    return low - 1
  }
}

/**
 * Reads lines from `from`, outside any fence, adding the regions it finds. It
 * stops before the first line `stop` accepts while outside every fence, and says
 * which line that was; past the end it says `doc.lines + 1`.
 */
function scan(doc: Text, from: number, regions: Region[], stop: (n: number) => boolean): number {
  let open: Omit<Region, 'end'> | null = null
  for (let n = from; n <= doc.lines; n++) {
    if (open === null && stop(n)) return n
    const text = doc.line(n).text
    const math = MATH_FENCE_RE.test(text)
    if (open === null) {
      const fence = fenceOpening(text)
      if (fence) open = { mark: fence.mark, depth: fence.depth, lang: fence.info.split(/\s/)[0], start: n }
      else if (math) open = { mark: '$$', depth: 0, lang: 'math', start: n }
      continue
    }
    // Its own mark, at least as long, with nothing after, as the markdown parser reads it (decision 239).
    if (open.mark === '$$' ? math : closesFence(text, open)) {
      regions.push({ ...open, end: n })
      open = null
    }
  }
  if (open !== null) regions.push({ ...open, end: 0 })
  return doc.lines + 1
}

/**
 * Every fenced region, read from the top. This cannot start at the viewport: a
 * code block scrolled into view mid-fence would otherwise be read as prose.
 */
export function scanFences(doc: Text): FenceIndex {
  const regions: Region[] = []
  scan(doc, 1, regions, () => false)
  return new FenceIndex(regions, doc.lines)
}

/**
 * The index after an edit, built from the one before it. The scan restarts
 * outside the fences above the edit and stops as soon as, past the edit, it is
 * outside every fence where the old scan was too: from there the text and so
 * the regions are the old ones, moved by the lines the edit added or removed.
 */
export function updateFences(old: FenceIndex, doc: Text, changes: ChangeSet): FenceIndex {
  if (changes.empty) return old
  let editFrom = -1
  let editTo = 0
  changes.iterChangedRanges((_fromA, _toA, fromB, toB) => {
    if (editFrom < 0) editFrom = fromB
    editTo = toB
  })
  const firstLine = doc.lineAt(editFrom).number
  const lastLine = doc.lineAt(editTo).number
  const shift = doc.lines - old.lines

  const restart = old.restartFor(firstLine)
  const regions = old.regions.slice(0, old.firstStartingFrom(restart))
  const stoppedAt = scan(doc, restart, regions, (n) => n > lastLine && old.outsideBefore(n - shift))
  for (const region of old.regions.slice(old.firstStartingFrom(stoppedAt - shift))) {
    regions.push({ ...region, start: region.start + shift, end: region.end === 0 ? 0 : region.end + shift })
  }
  return new FenceIndex(regions, doc.lines)
}

const known = new WeakMap<Text, FenceIndex>()

/** The index for this version of a note: the one the editor kept up, or a fresh scan. */
export function fencesOf(doc: Text): FenceIndex {
  let index = known.get(doc)
  if (index === undefined) {
    index = scanFences(doc)
    known.set(doc, index)
  }
  return index
}

/**
 * Keeps each version's index up to date from the last as the note is edited, so
 * the many passes that ask about fences on every keystroke share one, rather
 * than each reading the whole note again.
 */
export const fenceField = StateField.define<FenceIndex>({
  create: (state) => fencesOf(state.doc),
  update: (index, tr) => {
    if (!tr.docChanged) return index
    const next = updateFences(index, tr.state.doc, tr.changes)
    known.set(tr.state.doc, next)
    return next
  }
})
