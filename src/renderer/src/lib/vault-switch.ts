/**
 * Vault switches under way in this page, for stone-ctl. A switch ends with this page reloading into the other
 * vault, and that reload can come long after the click or key press that began it: stone-ctl waits here, where it
 * used to answer that nothing happened (decision 135). A reload starts this module again, with the new page.
 */
let underWay = 0
let reloading = false
const waiting: (() => void)[] = []

const over = (): boolean => underWay === 0 && !reloading

/** Run a switch, counted as under way from this call until its work has ended. */
export async function switchingVaults(work: () => Promise<void>): Promise<void> {
  underWay++
  try {
    await work()
  } finally {
    underWay--
    if (over()) for (const done of waiting.splice(0)) done()
  }
}

/** Reload this page into the vault main has opened. The switch is then over only when the page has gone. */
export function reloadIntoVault(): void {
  reloading = true
  window.location.reload()
}

/** Resolves once no switch is under way; never, once the page is reloading, since the page goes first. */
export function vaultSwitchOver(): Promise<void> {
  return over() ? Promise.resolve() : new Promise((resolve) => waiting.push(resolve))
}
