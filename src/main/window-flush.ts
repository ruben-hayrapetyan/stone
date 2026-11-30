/** `flushWindows` over Electron's IPC: main sends `app:flush`, and the window answers `app:flushed`. */
import { ipcMain, type BrowserWindow, type IpcMainEvent } from 'electron'
import { flushWindows } from './flush'

export function flushRendererSaves(windows: BrowserWindow[], timeoutMs = 1500): Promise<'flushed' | 'timed out'> {
  const live = windows.filter((win) => !win.isDestroyed() && !win.webContents.isCrashed())
  return flushWindows(
    live.map((win) => ({ id: win.webContents.id, send: () => win.webContents.send('app:flush') })),
    {
      onFlushed(listener) {
        const forward = (event: IpcMainEvent): void => listener(event.sender.id)
        ipcMain.on('app:flushed', forward)
        return () => ipcMain.removeListener('app:flushed', forward)
      }
    },
    timeoutMs
  )
}
