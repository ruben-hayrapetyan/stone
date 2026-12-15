import type { RunChunk } from './run-code'

/**
 * A block's output with text written to one of its streams. Consecutive writes to the same stream are one run of
 * text: the pane draws a span for each run, and a chatty program would otherwise build thousands of them.
 */
export function withText(chunks: RunChunk[], stream: RunChunk['stream'], text: string): RunChunk[] {
  const last = chunks[chunks.length - 1]
  if (last && last.stream === stream) return [...chunks.slice(0, -1), { stream, text: last.text + text }]
  return [...chunks, { stream, text }]
}

/**
 * Output that came for each block since it was last drawn. A program prints a line per message, and drawing the whole
 * output for each held the window for 71 s over 50,000 lines (decision 617); what comes meanwhile is drawn at once.
 */
export function createHeldOutput() {
  const held = new Map<string, RunChunk[]>()
  return {
    hold(key: string, stream: RunChunk['stream'], text: string): void {
      held.set(key, withText(held.get(key) ?? [], stream, text))
    },
    /** The block's output with what was held for it written after, which is then held no longer. */
    take(key: string, chunks: RunChunk[]): RunChunk[] {
      const more = held.get(key)
      if (!more) return chunks
      held.delete(key)
      return more.reduce((all, chunk) => withText(all, chunk.stream, chunk.text), chunks)
    },
    keys: (): string[] => [...held.keys()]
  }
}
