import { BrowserWindow } from 'electron'
import chokidar from 'chokidar'
import fs from 'node:fs/promises'
import path from 'node:path'
import { forgetSettings, settingsFile, writtenByStone } from './settings'

/**
 * The app's settings.json changes under a running Stone when it is edited by
 * hand or in Stone's own editor for it (PROGRESS.md decision 113). Its windows
 * read the settings again, as they already do for a vault's own file.
 */
export function watchAppSettings(): void {
  const file = path.resolve(settingsFile())
  const folder = path.dirname(file)
  // The settings folder is Chromium's too, and busy; only this one file matters.
  const watcher = chokidar.watch(folder, {
    ignoreInitial: true,
    depth: 0,
    ignored: (candidate: string) => path.resolve(candidate) !== file && path.resolve(candidate) !== folder,
    awaitWriteFinish: { stabilityThreshold: 120, pollInterval: 40 }
  })
  watcher.on('all', (_event, changed) => {
    if (path.resolve(changed) !== file) return
    void fs.readFile(file, 'utf8').catch(() => '').then((text) => {
      // Stone's own saves already reached the window that made them; telling every window again raced with typing.
      if (!writtenByStone(text)) tellWindows()
    })
  })
}

function tellWindows(): void {
  forgetSettings()
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('settings:changed', { vaultPath: null, problem: null })
  }
}
