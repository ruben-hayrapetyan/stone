/**
 * Notion's blocks that its markdown export writes as HTML. A callout is an `<aside>` block, which Stone showed as
 * the tags themselves around the text (decision 355).
 */

const FENCE_RE = /^\s*(`{3,}|~{3,})/

/**
 * Each callout as a note callout holding its lines, at the indent its `<aside>` had, as under a list item. An
 * `<aside>` inside a code block is code, and one that never closes is left as written.
 */
export function notionCallouts(body: string): string {
  const out: string[] = []
  let fence: string | null = null
  let callout: { indent: string; lines: string[] } | null = null
  for (const line of body.split('\n')) {
    if (callout) {
      if (line.trim() === '</aside>') {
        out.push(...quoted(callout.indent, callout.lines))
        callout = null
      } else callout.lines.push(line)
      continue
    }
    const marker = FENCE_RE.exec(line)?.[1]
    if (fence) {
      if (marker?.[0] === fence[0] && marker.length >= fence.length && line.trim() === marker) fence = null
    } else if (marker) fence = marker
    else if (line.trim() === '<aside>') {
      callout = { indent: /^\s*/.exec(line)![0], lines: [] }
      continue
    }
    out.push(line)
  }
  if (callout) out.push(`${callout.indent}<aside>`, ...callout.lines)
  return out.join('\n')
}

/** A callout's lines under its `[!note]`, without the blank lines Notion leaves at its ends. */
function quoted(indent: string, lines: string[]): string[] {
  const first = lines.findIndex((line) => line.trim() !== '')
  const last = lines.findLastIndex((line) => line.trim() !== '')
  const held = first === -1 ? [] : lines.slice(first, last + 1)
  const inner = (line: string): string => (line.startsWith(indent) ? line.slice(indent.length) : line.trimStart())
  return [`${indent}> [!note]`, ...held.map((line) => (line.trim() ? `${indent}> ${inner(line)}` : `${indent}>`))]
}
