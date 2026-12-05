/**
 * Past notifications (PROGRESS.md decision 102): every toast, kept after it
 * has gone, as VS Code's notification centre keeps them. Only the words and
 * the tone are kept; a toast's button, such as Undo, may no longer apply.
 */

export interface LoggedToast {
  id: number
  message: string
  tone: 'info' | 'success' | 'error'
  /** When it was last said, in milliseconds. */
  at: number
  /** How many times it was said in a row. */
  count: number
}

export interface NotificationLog {
  /** Newest first. */
  entries: LoggedToast[]
  unseen: number
  nextId: number
}

export const MAX_ENTRIES = 100

export const EMPTY_LOG: NotificationLog = { entries: [], unseen: 0, nextId: 1 }

export function logToast(log: NotificationLog, toast: { message: string; tone: LoggedToast['tone'] }, now: number): NotificationLog {
  const [latest, ...rest] = log.entries
  if (latest && latest.message === toast.message && latest.tone === toast.tone) {
    return { ...log, entries: [{ ...latest, at: now, count: latest.count + 1 }, ...rest], unseen: Math.max(log.unseen, 1) }
  }
  const entries = [{ id: log.nextId, ...toast, at: now, count: 1 }, ...log.entries].slice(0, MAX_ENTRIES)
  return { entries, unseen: Math.min(log.unseen + 1, entries.length), nextId: log.nextId + 1 }
}

export const markSeen = (log: NotificationLog): NotificationLog => ({ ...log, unseen: 0 })

export const clearLog = (log: NotificationLog): NotificationLog => ({ ...EMPTY_LOG, nextId: log.nextId })

export function timeOf(at: number): string {
  const date = new Date(at)
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}
