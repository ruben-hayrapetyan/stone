import type { CodeRunResult } from '@shared/types'

/**
 * The runs Run all makes of a note's blocks, top to bottom: each run is blocks next to each other in one session, or
 * blocks that each run on their own. A session's queue runs its blocks in order and drops the rest after a failure
 * (decision 153), so the blocks of one session start together; a run of another language waits for the run above it,
 * as two sessions started together raced, and a block below a failure in the other language ran anyway (third
 * audit, files-search 7).
 */
export function runBatches<T>(blocks: readonly T[], sessionOf: (block: T) => string | null): T[][] {
  const batches: T[][] = []
  for (const block of blocks) {
    const last = batches.at(-1)
    if (last && sessionOf(last[0]) === sessionOf(block)) last.push(block)
    else batches.push([block])
  }
  return batches
}

/** Whether a block's end stops Run all after it: anything but running to the end, as in Jupyter's Run All. */
export function stopsRunAll(end: { result: CodeRunResult | null; error: string | null }): boolean {
  const { result, error } = end
  return error !== null || !result || result.cancelled || result.timedOut || result.code !== 0
}
