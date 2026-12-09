/**
 * Waiting for a window's page to finish starting, after a reload: its control bridge answering and the app in
 * it booted. The bridge answers a moment before the app has its vault, and a reload reported then let the next
 * command find no vault (decision 135). The page is asked again and again rather than asked to answer once it
 * has booted: a wait the page held through its boot was lost by Chromium as "Promise was collected".
 */

const ASK_EVERY_MS = 100

export async function waitForPage(
  window: { isClosed(): boolean; booted(): Promise<boolean> },
  clock: { now(): number; sleep(ms: number): Promise<void> },
  timeoutMs: number
): Promise<'booted' | 'closed' | 'timed out'> {
  const deadline = clock.now() + timeoutMs
  while (!window.isClosed()) {
    // A page without its bridge yet can't answer, which means the same as not booted.
    if (await window.booted().catch(() => false)) return 'booted'
    if (clock.now() > deadline) return 'timed out'
    await clock.sleep(ASK_EVERY_MS)
  }
  return 'closed'
}
