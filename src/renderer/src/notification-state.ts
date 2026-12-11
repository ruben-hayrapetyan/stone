import { EMPTY_LOG, clearLog, logToast, markSeen, type NotificationLog } from './lib/notification-log'
import { useStone } from './store'

/**
 * The notification log (PROGRESS.md decision 102), kept outside the store
 * like the problems list: it follows the store's toasts rather than adding to
 * them, so the store needs no change to keep one.
 */

export interface NotificationView {
  log: NotificationLog
  open: boolean
}

let current: NotificationView = { log: EMPTY_LOG, open: false }
const listeners = new Set<() => void>()

export const notificationSnapshot = (): NotificationView => current

export function subscribeNotifications(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function change(next: NotificationView): void {
  current = next.open ? { ...next, log: markSeen(next.log) } : next
  for (const listener of listeners) listener()
}

export const setNotificationsOpen = (open: boolean): void => change({ ...current, open })

/** Clears the toasts on screen too, as VS Code's Clear All does, since they are in the list (decision 167). */
export function clearNotifications(): void {
  change({ ...current, log: clearLog(current.log) })
  useStone.getState().dismissAllToasts()
}

/** Logs each toast as it appears, and again each time the stack counts it once more. */
export function followToasts(): () => void {
  return useStone.subscribe((state, before) => {
    if (state.toasts === before.toasts) return
    const counted = new Map(before.toasts.map((toast) => [toast.id, toast.count]))
    let log = current.log
    for (const toast of state.toasts) {
      const was = counted.get(toast.id)
      if (was === undefined || toast.count > was) log = logToast(log, { message: toast.message, tone: toast.tone }, Date.now())
    }
    if (log !== current.log) change({ ...current, log })
  })
}
