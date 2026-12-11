import { useEffect, useRef, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { timeOf } from '../lib/notification-log'
import { clearNotifications, notificationSnapshot, setNotificationsOpen, subscribeNotifications } from '../notification-state'
import { IconBell } from '../ui/icons'

/**
 * The bell at the right of the status bar, with a dot while something has
 * been said that the list has not shown (PROGRESS.md decision 102). The list
 * is drawn by `NotificationList`, from the app itself: the status bar clips
 * what overflows it and is not there while no note is open.
 */
export function NotificationsBell() {
  const { log, open } = useSyncExternalStore(subscribeNotifications, notificationSnapshot)
  return (
    <button
      type="button"
      className="status-bar__item status-bar__bell"
      aria-label="Notifications"
      aria-expanded={open}
      title={log.unseen > 0 ? `${log.unseen} new notification${log.unseen === 1 ? '' : 's'}` : 'Notifications'}
      onClick={() => setNotificationsOpen(!open)}
    >
      <IconBell size={12} />
      {log.unseen > 0 && <span className="status-bar__bell-dot" />}
    </button>
  )
}

export function NotificationList() {
  const { open } = useSyncExternalStore(subscribeNotifications, notificationSnapshot)
  return open ? createPortal(<OpenList />, document.body) : null
}

function OpenList() {
  const { log } = useSyncExternalStore(subscribeNotifications, notificationSnapshot)
  const box = useRef<HTMLDivElement>(null)

  // The list takes the keys, so typing does not reach the note behind it, and gives them back when it closes
  // unless they have gone elsewhere meanwhile (decision 167).
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    box.current?.focus()
    return () => {
      const active = document.activeElement
      if (active === document.body || active === null || !active.isConnected) before?.focus()
    }
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      setNotificationsOpen(false)
    }
    const onPointer = (event: PointerEvent): void => {
      const target = event.target as Element | null
      if (!box.current?.contains(target) && !target?.closest('.status-bar__bell')) setNotificationsOpen(false)
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('pointerdown', onPointer, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('pointerdown', onPointer, true)
    }
  }, [])

  return (
    <div className="notifications" role="dialog" aria-label="Notifications" ref={box} tabIndex={-1}>
      <header className="notifications__head">
        <span>Notifications</span>
        <button type="button" className="notifications__clear" onClick={clearNotifications} disabled={log.entries.length === 0}>
          Clear all
        </button>
      </header>
      {log.entries.length === 0 ? (
        <p className="notifications__empty">No notifications</p>
      ) : (
        <ul className="notifications__list">
          {log.entries.map((entry) => (
            <li key={entry.id} className={`notifications__item notifications__item--${entry.tone}`}>
              <span className="notifications__message">
                {entry.message}
                {entry.count > 1 && <span className="notifications__count"> ×{entry.count}</span>}
              </span>{' '}
              <time className="notifications__time" dateTime={new Date(entry.at).toISOString()}>
                {timeOf(entry.at)}
              </time>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
