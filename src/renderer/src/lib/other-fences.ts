import { vizKind } from '@shared/viz-langs'
import { fenceInfo } from '@shared/code-langs'
import { closesFence, fenceOpening, type FenceOpening } from '@shared/fences'

/**
 * Fences that are not code: the figures, the queries, the pictures, each listed once something closes it. Each
 * block is closed by its own mark, as the editor reads it; pairing fence lines in order listed a ```stone example
 * shown inside a ~~~ block, and lost the blocks after a ~~~ line inside a query (decision 248).
 */
export function otherFences(content: string): Array<{ info: string; line: number; what: string }> {
  const out: Array<{ info: string; line: number; what: string }> = []
  let open: { fence: FenceOpening; start: number } | null = null

  content.split('\n').forEach((text, index) => {
    if (open === null) {
      const fence = fenceOpening(text)
      if (fence) open = { fence, start: index + 1 }
      return
    }
    if (!closesFence(text, open.fence)) return
    const { fence, start } = open
    open = null

    const { name } = fenceInfo(fence.info)
    if (!name) return
    const kind = vizKind(name)
    const what = kind
      ? 'figure'
      : name === 'stone'
        ? 'query'
        : name === 'mermaid'
          ? 'diagram'
          : name === 'svg'
            ? 'drawing'
            : name === 'math' || name === 'katex'
              ? 'maths'
              : ''
    if (what) out.push({ info: name, line: start, what })
  })

  return out
}
