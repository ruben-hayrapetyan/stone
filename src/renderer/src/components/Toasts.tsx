import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { notificationSnapshot, subscribeNotifications } from '../notification-state'
import { useStone } from '../store'
import { IconSpinner, IconX } from '../ui/icons'

type UpdateState =
  | { status: 'idle' }
  | { status: 'checking' }
  | { status: 'downloading'; percent: number }
  | { status: 'ready'; version: string }
  | { status: 'error'; message: string }

/**
 * The update notice.
 *
 * Deliberately the quietest thing on screen: one line, once the download has
 * already finished, saying the new version will be there next time. Nothing
 * modal, and nothing that restarts the app under someone mid-sentence.
 */
function UpdateNotice() {
  const [state, setState] = useState<UpdateState>({ status: 'idle' })

  useEffect(() => {
    void window.stone.updates.state().then((value) => setState(value as UpdateState))
    return window.stone.updates.onState((value) => setState(value as UpdateState))
  }, [])

  if (state.status !== 'ready') return null

  return (
    <div className="toast toast--update" role="status" aria-live="polite">
      <span className="toast__dot" />
      <span className="toast__message">
        Stone {state.version} is ready. It installs the next time you quit.
      </span>
    </div>
  )
}

/**
 * The toast stack.
 *
 * Two live regions rather than one: a single `polite` region carried every
 * tone, and polite means the screen reader finishes its current sentence first
 * — right for "Vault reindexed", wrong for a save that just failed.
 *
 * Hovering holds the dismissal timers, because a message that deletes itself
 * while it is being read is worse than no message.
 */
export function Toasts() {
  const toasts = useStone((s) => s.toasts)
  const dismissToast = useStone((s) => s.dismissToast)
  const dismissAllToasts = useStone((s) => s.dismissAllToasts)
  const holdToasts = useStone((s) => s.holdToasts)

  const running = useStone((s) => s.running)
  const errors = toasts.filter((t) => t.tone === 'error')
  const stack = useRef<HTMLDivElement>(null)
  /** Where the keyboard was before it came to the toasts, to go back to once none is left to go to. */
  const cameFrom = useRef<HTMLElement | null>(null)

  /**
   * A toast removed by a button that had the keyboard hands it to the next toast's Dismiss, or the one before, and
   * with none left back where it came from: it fell to the page's body, where the keyboard reaches nothing (678).
   */
  const dismissFrom = (id: number, button: HTMLElement): void => {
    const hadKeyboard = document.activeElement === button
    const at = toasts.findIndex((toast) => toast.id === id)
    const neighbour = toasts[at + 1] ?? toasts[at - 1]
    dismissToast(id)
    if (!hadKeyboard) return
    requestAnimationFrame(() => {
      const selector = neighbour ? `[data-toast-id="${neighbour.id}"] .toast__close` : null
      const next = selector ? stack.current?.querySelector<HTMLElement>(selector) : null
      const back = cameFrom.current?.isConnected ? cameFrom.current : null
      ;(next ?? back)?.focus()
    })
  }
  // While the notifications list is open the toasts are in it, and drawn over it they hid it (decision 167).
  const listOpen = useSyncExternalStore(subscribeNotifications, notificationSnapshot).open
  // A stack hidden under the pointer never hears the pointer leave, and stayed held after the list closed.
  useEffect(() => {
    if (listOpen) holdToasts(false)
  }, [listOpen, holdToasts])
  if (listOpen) return null

  return (
    <div
      className="toasts"
      ref={stack}
      onFocus={(event) => {
        const from = event.relatedTarget
        if (from instanceof HTMLElement && !event.currentTarget.contains(from)) cameFrom.current = from
      }}
      onPointerEnter={() => holdToasts(true)}
      onPointerLeave={() => holdToasts(false)}
    >
      {errors.length > 1 && (
        <button type="button" className="toasts__clear" onClick={dismissAllToasts}>
          Dismiss all {errors.length}
        </button>
      )}

      <UpdateNotice />

      {running.map((task) => (
        <div key={task.id} className="toast toast--task" role="status" aria-live="polite">
          <IconSpinner size={13} />
          <span className="toast__message">{task.label}</span>
        </div>
      ))}

      {toasts.map((toast) => (
        <div
          key={toast.id}
          data-toast-id={toast.id}
          className={`toast toast--${toast.tone}`}
          role={toast.tone === 'error' ? 'alert' : 'status'}
          aria-live={toast.tone === 'error' ? 'assertive' : 'polite'}
        >
          <span className="toast__dot" />
          {/* Selectable, not a button label: an error you cannot select is an
              error you cannot report. */}
          <span className="toast__message">{toast.message}</span>
          {toast.count > 1 && (
            <span className="toast__count" aria-label={`${toast.count} times`}>
              ×{toast.count}
            </span>
          )}
          {toast.action && (
            <button
              type="button"
              className="toast__action"
              onClick={(event) => {
                toast.action?.run()
                dismissFrom(toast.id, event.currentTarget)
              }}
            >
              {toast.action.label}
            </button>
          )}
          {toast.tone === 'error' && (
            <button
              type="button"
              className="toast__action"
              onClick={() => {
                void navigator.clipboard.writeText(toast.message)
              }}
            >
              Copy
            </button>
          )}
          <button
            type="button"
            className="toast__close"
            aria-label="Dismiss"
            onClick={(event) => dismissFrom(toast.id, event.currentTarget)}
          >
            <IconX size={11} />
          </button>
        </div>
      ))}
    </div>
  )
}
