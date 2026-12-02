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
    blockOf: (runId: string): string | null => blockOfRun.get(runId) ?? null,
    size: (): number => blockOfRun.size
  }
}
