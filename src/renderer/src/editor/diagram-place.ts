import type { Text } from '@codemirror/state'
import type { RunnableFence } from './run-code'

/**
 * What marks a `boxes` block as this button's work, so the next press replaces
 * it rather than stacking a second figure under the first. `readSource` drops
 * `#` lines, so it costs the drawing nothing — and a figure the user has moved
 * or rewritten is no longer marked, and is left alone.
 */
export const DIAGRAM_MARK = '# drawn from the Java block above'

/**
 * Where the figure for a block goes in the note as it is now, and what to say; or only what to say, when the block
 * is gone.
 *
 * The block is found again rather than trusted: running it took a second or two
 * and the note is live the whole time, so the line numbers taken when the
 * button was pressed may well have moved. Matching on the text is what makes an
 * edit *elsewhere* in the note harmless, and an edit to this block honest — a
 * figure of what the code used to be would be worse than none.
 */
export function placeDiagram(
  doc: Text,
  fences: RunnableFence[],
  drawn: RunnableFence,
  source: string
): { change?: { from: number; to: number; insert: string }; message: string } {
  const same = fences[drawn.index]
  const fence = same && same.code === drawn.code ? same : fences.find((one) => one.code === drawn.code)
  if (!fence) return { message: 'The block changed while it was running, so the figure was not written.' }

  const block = `\`\`\`boxes\n${DIAGRAM_MARK}\n${source.trim()}\n\`\`\``
  const range = diagramRange(doc, fence.endLine)
  return {
    change: { from: range.from, to: range.to, insert: range.replacing ? block : `\n\n${block}` },
    message: range.replacing ? 'Figure redrawn below.' : 'Figure drawn below.'
  }
}

/**
 * The span the figure occupies: the one this block drew last time, or the empty
 * point just after it.
 *
 * Only a `boxes` block carrying the marker is replaced. A figure the user wrote
 * themselves, or moved, is theirs — the second press writes a new one rather
 * than overwriting work Stone did not do.
 */
function diagramRange(doc: Text, endLine: number): { from: number; to: number; replacing: boolean } {
  let n = endLine + 1
  while (n <= doc.lines && doc.line(n).text.trim() === '') n++

  if (
    n < doc.lines &&
    /^\s*```\s*boxes\s*$/.test(doc.line(n).text) &&
    doc.line(n + 1).text.trim() === DIAGRAM_MARK
  ) {
    for (let close = n + 1; close <= doc.lines; close++) {
      if (/^\s*```\s*$/.test(doc.line(close).text)) {
        return { from: doc.line(n).from, to: doc.line(close).to, replacing: true }
      }
    }
  }

  const end = doc.line(endLine).to
  return { from: end, to: end, replacing: false }
}
