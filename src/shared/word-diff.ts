/**
 * A word-level diff, for showing what an edit changed before it is accepted:
 * Claude's rewrite of a selection, struck through and underlined in place.
 */

export interface DiffPart {
  kind: 'same' | 'del' | 'ins'
  text: string
}

/**
 * Past this many differences the texts are shown as one taken out and one put
 * in: a rewrite that thorough reads no better word by word, and the search's
 * memory grows with the square of it.
 */
const MAX_EDITS = 1000

// A combining mark is part of its word, so a Hindi word is changed whole and not a vowel sign at a time (decision 278).
const TOKEN = /\n|[^\S\n]+|[\p{L}\p{M}\p{N}_]+|[^\s\p{L}\p{M}\p{N}_]/gu

function tokens(text: string): string[] {
  return text.match(TOKEN) ?? []
}

type Step = { kind: DiffPart['kind']; text: string }

/** Myers' shortest edit script, walked back from the end. */
function editScript(a: string[], b: string[]): Step[] | null {
  const offset = MAX_EDITS + 1
  const v = new Int32Array(2 * MAX_EDITS + 3)
  const trace: Int32Array[] = []
  for (let d = 0; d <= Math.min(a.length + b.length, MAX_EDITS); d++) {
    trace.push(v.slice())
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1]) ? v[offset + k + 1] : v[offset + k - 1] + 1
      let y = x - k
      while (x < a.length && y < b.length && a[x] === b[y]) {
        x++
        y++
      }
      v[offset + k] = x
      if (x >= a.length && y >= b.length) return walkBack(trace, a, b, offset)
    }
  }
  return null
}

function walkBack(trace: Int32Array[], a: string[], b: string[], offset: number): Step[] {
  const steps: Step[] = []
  let x = a.length
  let y = b.length
  for (let d = trace.length - 1; d >= 0; d--) {
    const v = trace[d]
    const k = x - y
    const prevK = k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1]) ? k + 1 : k - 1
    const prevX = v[offset + prevK]
    const prevY = prevX - prevK
    while (x > prevX && y > prevY) {
      steps.push({ kind: 'same', text: a[--x] })
      y--
    }
    if (d === 0) break
    if (x === prevX) steps.push({ kind: 'ins', text: b[--y] })
    else steps.push({ kind: 'del', text: a[--x] })
  }
  return steps.reverse()
}

/** Join neighbours of a kind, and put what was taken out before what replaced it. */
function merge(steps: Step[]): DiffPart[] {
  const parts: DiffPart[] = []
  let del = ''
  let ins = ''
  const flush = (): void => {
    if (del) parts.push({ kind: 'del', text: del })
    if (ins) parts.push({ kind: 'ins', text: ins })
    del = ins = ''
  }
  for (const step of steps) {
    if (step.kind === 'del') del += step.text
    else if (step.kind === 'ins') ins += step.text
    else {
      flush()
      const last = parts[parts.length - 1]
      if (last?.kind === 'same') last.text += step.text
      else parts.push({ kind: 'same', text: step.text })
    }
  }
  flush()
  return parts
}

export function wordDiff(before: string, after: string): DiffPart[] {
  const a = tokens(before)
  const b = tokens(after)
  const steps = editScript(a, b) ?? [
    { kind: 'del' as const, text: before },
    { kind: 'ins' as const, text: after }
  ]
  return merge(steps)
}

/**
 * A rewrite as it goes back over the selection. Claude's answer arrives
 * trimmed, and a selection that took in the line break at its end would
 * otherwise join the next line onto it when accepted.
 */
export function withSameEdges(original: string, replacement: string): string {
  const lead = /^\s*/.exec(original)![0]
  const trail = /\s*$/.exec(original.slice(lead.length))![0]
  return lead + replacement.trim() + trail
}
