/**
 * What an action caused: the toasts, console errors, native dialogs and outside
 * effects that followed it, and whether it reloaded or closed the window.
 *
 * Opening a vault reloads the page and Mod+W closes the window. Either kills
 * the page mid-command, and Chromium then reports the lost page as a failure.
 * The command worked, so that becomes part of the report instead.
 */
import type { LogEntry } from './log-text'

export interface ActionPage {
  isClosed(): boolean
  /** How many times a document has loaded in the window, so a reload can be noticed. */
  loads(): number
  call<T>(name: string, ...args: unknown[]): Promise<T>
  settle(ms: number): Promise<void>
  /** Resolve once a page that reloaded can answer again. */
  waitUntilLoaded(): Promise<void>
}

export interface EventSources {
  console: LogEntry[]
  dialogs: unknown[]
  external: unknown[]
  popups: unknown[]
}

const LOST_PAGE =
  /Execution context was destroyed|Cannot find context with specified id|Inspected target navigated or closed|target closed|Object has been destroyed|No window is open/i

/** What the driver says when a page has no control bridge (yet). */
const NO_BRIDGE = /has not loaded its control bridge yet/

/** Whether an error only says the page went away under the command. */
export function isLostPage(error: unknown): boolean {
  return error instanceof Error && LOST_PAGE.test(error.message)
}

async function toastsSince(page: ActionPage, lastId: number): Promise<unknown[]> {
  return page.call<unknown[]>('toastsSince', lastId)
}

export async function withEvents(
  page: ActionPage,
  sources: EventSources,
  settleMs: number,
  act: () => Promise<unknown>
): Promise<Record<string, any>> {
  let hadBridge = true
  const lastToast = await page.call<number>('lastToastId').catch(() => {
    hadBridge = false
    return 0
  })
  const loadsBefore = page.loads()
  const mark = {
    console: sources.console.length,
    dialogs: sources.dialogs.length,
    external: sources.external.length,
    popups: sources.popups.length
  }

  /** Whether a failure only says the page went away under the action, or was replaced by a reload. */
  const goneWithPage = (error: unknown): boolean =>
    isLostPage(error) ||
    page.isClosed() ||
    page.loads() !== loadsBefore ||
    // A reload's new page exists a moment before it counts as loaded or has its bridge. A bridge that
    // answered before the action and is missing after it means the page was replaced under it.
    (hadBridge && error instanceof Error && NO_BRIDGE.test(error.message))

  /** What became of the window, once a page that went away has come back. */
  async function windowNow(wentAway: boolean): Promise<'closed' | 'reloaded' | 'same'> {
    if (page.isClosed()) return 'closed'
    if (!wentAway && page.loads() === loadsBefore) return 'same'
    await page.waitUntilLoaded()
    // A window can take a moment to close after its page has gone.
    if (page.isClosed()) return 'closed'
    return page.loads() !== loadsBefore ? 'reloaded' : 'same'
  }

  let result: unknown = {}
  let wentAway = false
  try {
    result = (await act()) ?? {}
    await page.settle(settleMs)
  } catch (error) {
    if (!goneWithPage(error)) throw error
    wentAway = true
  }

  const fromMain = {
    errors: sources.console.slice(mark.console).filter((entry) => entry.level === 'error').map((entry) => entry.text),
    dialogs: sources.dialogs.slice(mark.dialogs),
    external: sources.external.slice(mark.external),
    popups: sources.popups.slice(mark.popups)
  }
  const shaped = typeof result === 'object' && result !== null ? result : { value: result }
  const closed = { ...shaped, events: { window: 'closed', toasts: [], ...fromMain } }
  // A new page numbers its toasts from the start again.
  const reloaded = async () => ({ ...shaped, events: { window: 'reloaded', toasts: await toastsSince(page, 0), ...fromMain } })

  const now = await windowNow(wentAway)
  if (now === 'closed') return closed
  if (now === 'reloaded') return reloaded()
  try {
    // A click or key press is answered once the page has handled it, and a vault switch it began reloads the page
    // later, on a busy machine long after it settled; the page answers this when the switch failed, or never
    // (decision 135).
    await page.call('vaultSwitchOver')
    const toasts = await toastsSince(page, lastToast)
    if (page.loads() === loadsBefore) return { ...shaped, events: { toasts, ...fromMain } }
  } catch (error) {
    // A reload can also begin after the page settled, while its toasts are read: on a busy machine a vault
    // switch outlasted the settle, and was reported as nothing happening (decision 133).
    if (!goneWithPage(error)) throw error
  }
  const later = await windowNow(true)
  if (later === 'closed') return closed
  if (later === 'reloaded') return reloaded()
  return { ...shaped, events: { toasts: await toastsSince(page, lastToast), ...fromMain } }
}
