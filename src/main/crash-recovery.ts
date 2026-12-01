import { dialog, type BrowserWindow } from 'electron'
import { crashNotice, respondToCrash } from './crash-policy'

// What each reloaded window tells its user once it is back, by window id.
const notices = new Map<number, string>()

/** Reload a window whose page dies, and ask instead once it keeps dying. The decisions are in crash-policy. */
export function recoverFromCrashes(win: BrowserWindow): void {
  let recent: number[] = []

  const reload = (reason: string): void => {
    notices.set(win.id, crashNotice(reason))
    win.webContents.reload()
  }

  win.webContents.on('render-process-gone', (_event, details) => {
    console.error(`[stone] renderer process gone: ${details.reason}`)
    if (win.isDestroyed()) return
    const response = respondToCrash(details.reason, recent, Date.now())
    recent = response.recent
    if (response.action === 'reload') reload(details.reason)
    if (response.action === 'ask') {
      void dialog
        .showMessageBox(win, {
          type: 'error',
          message: 'This window keeps crashing.',
          detail: 'It crashed several times in the last minute. Reopening may crash it again.',
          buttons: ['Reopen', 'Close window'],
          defaultId: 0,
          cancelId: 1
        })
        .then(({ response: choice }) => {
          if (win.isDestroyed()) return
          recent = []
          if (choice === 0) reload(details.reason)
          else win.close()
        })
    }
  })

  win.on('closed', () => notices.delete(win.id))
}

/** The reloaded page's notice, once: a second boot of the same page has nothing to report. */
export function takeCrashNotice(win: BrowserWindow | null): string | null {
  if (!win) return null
  const notice = notices.get(win.id) ?? null
  notices.delete(win.id)
  return notice
}
