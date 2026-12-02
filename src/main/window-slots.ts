/**
 * Which numbered session a new window gets. A window's local storage lives in
 * its session, so a window reopened from the Dock after the last one closed
 * must get the same number back, or it starts with nothing remembered.
 */
export function freeWindowSlot(open: ReadonlySet<number>): number {
  let slot = 1
  while (open.has(slot)) slot++
  return slot
}
