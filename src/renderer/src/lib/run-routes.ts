/**
 * Which code block a run's output belongs to.
 *
 * Output comes from main as messages addressed by run id, and the run's result
 * comes back as the answer to the call that started it. Electron does not keep
 * the two in order: the result often arrived first, the route was forgotten
 * when it did, and the end of the output, often a whole traceback, was thrown
 * away. A route now lasts until its block runs again; output from that earlier
 * run is then dropped, so it never mixes into the new run's.
 */
export function createRunRoutes() {
  const blockOfRun = new Map<string, string>()
  const latestRun = new Map<string, string>()
  return {
    start(block: string, runId: string): void {
      const earlier = latestRun.get(block)
      if (earlier !== undefined) blockOfRun.delete(earlier)
      latestRun.set(block, runId)
      blockOfRun.set(runId, block)
    },
    /** A note moved: its blocks' runs, finished or still going, are filed under its new path (decision 169). */
    move(moved: (relPath: string) => string): void {
      for (const [runId, block] of blockOfRun) blockOfRun.set(runId, movedRunKey(block, moved))
      for (const [block, runId] of [...latestRun]) {
        latestRun.delete(block)
        latestRun.set(movedRunKey(block, moved), runId)
      }
    },
    blockOf: (runId: string): string | null => blockOfRun.get(runId) ?? null,
    size: (): number => blockOfRun.size
  }
}

/**
 * A block's run key after its note moved: the note's path, then `@` and the block's id or `#` and its place, as
 * `fenceKey` writes it. The id is the digits at the end, so a note's name may hold `@` or `#` itself.
 */
export function movedRunKey(key: string, moved: (relPath: string) => string): string {
  // Always matches: the block part is optional.
  const [, notePath, block] = /^(.*?)((?:[@#]\d+)?)$/.exec(key)!
  return moved(notePath) + block
}
