// First, so a controlled app has moved its settings folder before anything reads it.
import { attachControl, controlMode, controlVault, controlWindowOptions, revealControlWindow, startControl } from './control'
import { app, BrowserWindow, ipcMain, nativeTheme, screen, session, shell, systemPreferences } from 'electron'
import path from 'node:path'
import fs from 'node:fs/promises'
import fsSync from 'node:fs'
import {
  createWindowVault,
  handle,
  languageServers,
  registerIpc,
  stopDebugging,
  setNewWindowHandler,
  terminals,
  vaultOpened,
  vaultOpening
} from './ipc'
import { rememberOpenProblem, vaultProblem } from './vault/check'
import { activeWindow, allVaultPaths, allVaults, windowCount } from './windows'
import { loadSettings, peekSettings } from './settings'
import { settingsFor, watchOnly } from './vault-settings'
import { CHROME_BG, OVERLAY, applyThemeChrome, nativeSource, resolveTheme } from './window-chrome'
import { STONE_PROTOCOL, registerProtocolHandler, registerProtocolScheme } from './protocol'
import { freeWindowSlot } from './window-slots'
import {
  handleUrl,
  markdownFromArgv,
  openMarkdownFile,
  registerCapture,
  registerOpenFile,
  teardownCapture,
  urlFromArgv
} from './capture'
import { stopClipper } from './clipper'
import { reloadPlugins, shutdownPlugins } from './plugins'
import { cancelAllRuns } from './run-code'
import { endAllSessions } from './code-session'
import { acceptContextCommands, registerSpellingMenu } from './spelling'
import { buildAppMenu, takeWaitingCommand, whenNoWindow, type MenuCommand } from './menu'
import { watchAppSettings } from './settings-watch'
import { checkForUpdates, registerUpdater, updateState } from './updater'
import { flushRendererSaves } from './window-flush'
import { recoverFromCrashes } from './crash-recovery'
import type { Vault } from './vault/store'
import { placeNewWindow, type WindowPlace } from './window-place'

const isDev = !app.isPackaged

// Schemes can only be declared before the app is ready, so this runs at import.
registerProtocolScheme()
registerOpenFile()

type WindowState = WindowPlace

function stateFile(): string {
  return path.join(app.getPath('userData'), 'window-state.json')
}

function iconFile(): string {
  return path.join(app.getAppPath(), 'build', 'icon.png')
}

async function fileExists(p: string): Promise<boolean> {
  try {
    await fs.access(p)
    return true
  } catch {
    return false
  }
}

/**
 * Keep a restored window on a screen that still exists.
 *
 * Bounds are saved verbatim, so a window last closed on an external monitor is
 * restored to coordinates that, once the laptop is undocked, name a point no
 * display covers — the window opens off-screen with no way back but deleting
 * the state file. Anything that does not overlap a live display by a reasonable
 * margin gets centred on the primary one instead.
 */
function clampToDisplays(state: WindowState): WindowState {
  if (state.x === undefined || state.y === undefined) return state

  const rect = { x: state.x, y: state.y, width: state.width, height: state.height }
  const visible = screen.getAllDisplays().some((display) => {
    const a = display.workArea
    const overlapX = Math.min(rect.x + rect.width, a.x + a.width) - Math.max(rect.x, a.x)
    const overlapY = Math.min(rect.y + rect.height, a.y + a.height) - Math.max(rect.y, a.y)
    // Enough of the title bar to grab, not merely a corner pixel.
    return overlapX > 120 && overlapY > 60
  })
  if (visible) return state

  const { workArea } = screen.getPrimaryDisplay()
  const width = Math.min(state.width, workArea.width)
  const height = Math.min(state.height, workArea.height)
  return {
    ...state,
    width,
    height,
    x: workArea.x + Math.round((workArea.width - width) / 2),
    y: workArea.y + Math.round((workArea.height - height) / 2)
  }
}

async function readWindowState(): Promise<WindowState> {
  try {
    const raw = await fs.readFile(stateFile(), 'utf8')
    return clampToDisplays({ width: 1360, height: 900, ...(JSON.parse(raw) as Partial<WindowState>) })
  } catch {
    return { width: 1360, height: 900 }
  }
}

function currentPlace(win: BrowserWindow): WindowState {
  return {
    ...win.getNormalBounds(),
    maximized: win.isMaximized(),
    fullScreen: win.isFullScreen(),
    zoomLevel: win.webContents.getZoomLevel()
  }
}

async function persistWindowState(win: BrowserWindow): Promise<void> {
  if (win.isDestroyed()) return
  const state = currentPlace(win)
  try {
    await fs.mkdir(path.dirname(stateFile()), { recursive: true })
    await fs.writeFile(stateFile(), JSON.stringify(state), 'utf8')
  } catch {
    // Losing window position is not worth surfacing to the user.
  }
}

/**
 * The same write, synchronously, for the `close` handler.
 *
 * An async write started as the window closes races the process exit, and the
 * one time it reliably loses is the one that matters: a resize made just before
 * quitting, which is exactly when the user expects the size to stick. The
 * payload is one small object, so blocking for it costs nothing.
 */
function persistWindowStateSync(win: BrowserWindow): void {
  if (win.isDestroyed()) return
  const state = currentPlace(win)
  try {
    fsSync.mkdirSync(path.dirname(stateFile()), { recursive: true })
    fsSync.writeFileSync(stateFile(), JSON.stringify(state), 'utf8')
  } catch {
    // Losing window position is not worth surfacing to the user.
  }
}

/** The session numbers of the windows open now. */
const openWindowSlots = new Set<number>()

/**
 * A window, its own vault, and — one folder open in each — don't have to be
 * the same folder.
 *
 * Each gets its own session rather than sharing `defaultSession`,
 * which is what lets `stone-file://` resolve against the right vault: a
 * custom scheme's requests carry no reference to the window that made them,
 * so the only way to answer two windows' asset requests differently is to
 * answer them on two different sessions in the first place.
 */
/**
 * Open a vault in a new window. Only a remembered vault that can be read is reopened: `Vault.open` creates whatever
 * directory it's given, which is right when the user just chose one, but a folder that vanished (moved, deleted, an
 * unmounted drive) should not come back as a blank folder standing in for it. The window opens to Welcome, which
 * says why (decision 119).
 */
async function openInWindow(winVault: Vault, vaultPath: string, enabledPlugins: string[]): Promise<void> {
  const problem = await vaultProblem(vaultPath)
  if (problem) return rememberOpenProblem(winVault, { vaultPath, message: problem })
  try {
    await winVault.open(vaultPath)
    await vaultOpened(vaultPath)
    if (enabledPlugins.length > 0) void reloadPlugins(vaultPath, enabledPlugins).catch(() => undefined)
  } catch (err) {
    rememberOpenProblem(winVault, { vaultPath, message: (err as Error).message })
  }
}

async function createWindow(vaultPath?: string | null): Promise<BrowserWindow> {
  const settings = await loadSettings()
  // A window already open is not hidden by the new one, which opens a step down and right of it (decision 667).
  const open = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0] ?? null
  const state = clampToDisplays(placeNewWindow(await readWindowState(), open ? open.getNormalBounds() : null))
  const theme = resolveTheme(settings.theme)

  // macOS takes its icon from the bundle, so setting it here would be ignored.
  const icon =
    process.platform === 'darwin' || !(await fileExists(iconFile())) ? undefined : iconFile()

  // `persist:` keeps the session on disk. Without it the session lived in memory, so
  // local storage (the tree's open folders, folded tags) was lost on every quit.
  const slot = freeWindowSlot(openWindowSlots)
  openWindowSlots.add(slot)
  const windowSession = session.fromPartition(`persist:stone-window-${slot}`)

  const options: Electron.BrowserWindowConstructorOptions = {
    icon,
    width: state.width,
    height: state.height,
    x: state.x,
    y: state.y,
    // Small enough for two windows side by side on a laptop; the side panel folds below what it needs (decision 122).
    minWidth: 600,
    minHeight: 400,
    show: false,
    backgroundColor: CHROME_BG[theme],
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'hidden',
    trafficLightPosition: { x: 16, y: 18 },
    titleBarOverlay:
      process.platform === 'darwin' ? undefined : { ...OVERLAY[theme], height: 46 },
    // A faint vibrancy on macOS keeps the chrome from reading as a flat rectangle.
    vibrancy: process.platform === 'darwin' ? 'under-window' : undefined,
    visualEffectState: 'active',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      session: windowSession,
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: true
    }
  }
  const win = new BrowserWindow(controlMode ? controlWindowOptions(options) : options)
  if (controlMode) attachControl(win)

  const winVault = createWindowVault(win)
  registerProtocolHandler(
    windowSession,
    winVault,
    () => peekSettings().libraryFolders.map((f) => f.path),
    async () => (await settingsFor(winVault.vaultPath)).attachmentsFolder
  )
  win.on('closed', () => {
    // A session outlives its window, and the next window given this slot registers its own vault's handler.
    windowSession.protocol.unhandle(STONE_PROTOCOL)
    openWindowSlots.delete(slot)
    // Its vault has left the list by now: the list's own listener was added first, as the window was registered.
    watchOnly(allVaultPaths())
  })

  // The page loads while the vault is read, and says so: the window had shown nothing until every note was read, 4.5 s
  // in 5,000 notes. The page asks for the vault once it is open (decision 660).
  if (vaultPath) vaultOpening(winVault, openInWindow(winVault, vaultPath, settings.enabledPlugins))

  if (state.maximized) win.maximize()
  // The zoom View › Zoom In left, which opened at actual size again (decision 681). Set once the page has loaded,
  // since a zoom set before belongs to no page yet. Set at actual size too: Electron keeps a zoom of its own for the
  // page and writes it when it gets to it, and one not written as Stone quit came back over this one (decision 697).
  win.webContents.once('did-finish-load', () => win.webContents.setZoomLevel(state.zoomLevel ?? 0))
  if (state.fullScreen) win.setFullScreen(true)

  // Show on first paint, but never let a renderer problem leave the user with
  // an invisible running app: fall back to showing the window regardless.
  let shown = false
  const reveal = (): void => {
    if (shown || win.isDestroyed()) return
    shown = true
    if (controlMode) revealControlWindow(win)
    else win.show()
  }
  win.once('ready-to-show', reveal)
  setTimeout(reveal, 4000)

  win.webContents.on('did-fail-load', (_e, code, description, url) => {
    console.error(`[stone] renderer failed to load (${code}) ${description} ${url}`)
    reveal()
  })

  recoverFromCrashes(win)

  win.webContents.on('console-message', (_e, level, message, line, sourceId) => {
    if (level >= 2) console.error(`[renderer] ${message} (${sourceId}:${line})`)
  })

  registerSpellingMenu(win.webContents)

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })

  let saveTimer: NodeJS.Timeout | null = null
  const scheduleSave = (): void => {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => void persistWindowState(win), 400)
  }
  win.on('resize', scheduleSave)
  win.on('move', scheduleSave)
  win.on('close', () => persistWindowStateSync(win))

  const notifyMaximize = (): void =>
    win.webContents.send('window:maximized', win.isMaximized())
  win.on('maximize', notifyMaximize)
  win.on('unmaximize', notifyMaximize)

  if (isDev && process.env.ELECTRON_RENDERER_URL) {
    await win.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    await win.loadFile(path.join(__dirname, '../renderer/index.html'))
  }

  return win
}

/** What `navigator.clipboard.writeText` asks Chromium for. */
const COPY_PERMISSION = 'clipboard-sanitized-write'

/**
 * Deny every permission a renderer asks for, bar writing to the clipboard.
 *
 * Chromium denies by default unless the embedder says otherwise, but
 * Electron installs no handler at all — so without this, the default is
 * effectively "ask the OS," which is wrong for an app with no reason to want
 * the camera, the microphone, the screen, or a notification stream it did not
 * ask for through `Notification` in main.
 *
 * Each window carries its own session rather than the shared default one, so
 * this is installed on every webContents as it is created — main's own and
 * any offscreen host's — rather than once on `session.defaultSession`.
 */
function denyMediaPermissions(): void {
  // The one exception: writing text to the clipboard. `navigator.clipboard
  // .writeText` — every Copy button in the app — is gated on this, and a blanket
  // refusal made them all report "Failed". Reading the clipboard stays denied;
  // paste arrives through the paste event, which needs no permission.
  app.on('web-contents-created', (_event, contents) => {
    contents.session.setPermissionRequestHandler((_c, permission, callback) =>
      callback(permission === COPY_PERMISSION)
    )
    contents.session.setPermissionCheckHandler((_c, permission) => permission === COPY_PERMISSION)
  })
}

/**
 * Answer the preload's synchronous question: which theme is in force?
 *
 * The renderer cannot paint the right theme on its first frame without knowing
 * this before any page script runs, and the CSP rightly forbids the inline
 * bootstrap script that would normally carry it. `sendSync` in the preload is
 * the remaining way in, and it is cheap: one cached settings read, once per
 * window, before the first paint.
 */
function registerThemeHint(): void {
  ipcMain.on('theme:resolved', (event) => {
    event.returnValue = resolveTheme(peekSettings().theme)
  })
}

/**
 * Follow the OS when the user has asked to.
 *
 * `nativeTheme.themeSource = 'system'` makes Electron's own chrome follow along,
 * but nothing tells the renderer, so the app would keep whatever palette it had
 * when macOS crossed into dark mode at sunset.
 */
function watchSystemTheme(): void {
  nativeTheme.on('updated', () => {
    if (peekSettings().theme !== 'system') return
    const resolved = nativeTheme.shouldUseDarkColors ? 'dark' : 'light'
    applyThemeChrome(resolved)
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) win.webContents.send('theme:changed', resolved)
    }
  })
}

app.whenReady().then(async () => {
  app.setAppUserModelId('com.stone.app')

  // Every window opens blank (see below), so macOS's window restoration has
  // nothing to give back; all it did was ask, after any copy stopped by force
  // (every test run's), whether to reopen windows "it unexpectedly quit while
  // reopening" (decision 109). Read at the next launch, which is the one asked.
  if (process.platform === 'darwin') systemPreferences.setUserDefault('ApplePersistenceIgnoreState', 'boolean', true)

  // A packaged build gets its dock icon from Stone.app; `npm run dev` runs the
  // stock Electron.app instead, whose icon and name are Electron's. The name is
  // fixed in the bundle by scripts/patch-dev-electron.mjs — the icon has to be
  // set here, because macOS caches the one it read from the bundle at launch.
  if (isDev && process.platform === 'darwin' && (await fileExists(iconFile()))) {
    app.dock?.setIcon(iconFile())
  }

  const settings = await loadSettings()
  nativeTheme.themeSource = nativeSource(settings.theme)

  denyMediaPermissions()
  registerIpc()
  setNewWindowHandler(async (vaultPath) => {
    await createWindow(vaultPath)
  })
  registerThemeHint()
  watchSystemTheme()

  // A menu before the renderer has reported anything, so the window never opens
  // menuless; it is rebuilt with real labels and accelerators once it has.
  buildAppMenu([])
  acceptContextCommands()
  whenNoWindow(() => void createWindow(null))
  ipcMain.on('menu:commands', (event, commands: MenuCommand[]) => {
    buildAppMenu(commands)
    // A window reports its commands once it can run them, so one opened for a menu command runs it now.
    const waiting = takeWaitingCommand()
    if (waiting) event.sender.send('menu:invoke', waiting)
  })

  registerUpdater()
  watchAppSettings()
  // Through the same envelope as every other call: answered bare, the preload read each reply as a failure.
  handle('update:check', () => {
    checkForUpdates(true)
    return updateState()
  })
  handle('update:state', () => updateState())

  if (controlMode) {
    // A controlled app must not claim the user's `stone://` links, capture
    // shortcut or menu-bar icon from their own copy of Stone.
    startControl()
  } else {
    registerCapture(
      {
        // Capture has to work with the window closed, which on macOS is the
        // normal state of a running app — so this creates one when there is none
        // rather than dropping the keystroke. It opens blank, same as any other
        // fresh window — see the note below.
        ensureWindow: async () => activeWindow() ?? (await createWindow(null))
      },
      { shortcut: settings.captureShortcut, tray: settings.trayEnabled }
    )
  }

  // Every window starts blank rather than reopening the last vault — Welcome,
  // not a silent jump back into whatever was open when the app last quit.
  await createWindow(controlVault())

  app.on('activate', () => {
    if (windowCount() === 0) void createWindow(null)
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

/**
 * Let the renderer write what it still has in a debounce timer.
 *
 * The renderer saves 900ms after the last keystroke, so quitting mid-sentence
 * used to drop it. `beforeunload` catches most exits, but not the ones that
 * begin here — ⌘Q, the dock menu, a system logout — so the quit is held for one
 * round-trip. Bounded, because a wedged renderer must not make the app
 * unquittable.
 */
let flushed = false

app.on('before-quit', (event) => {
  const windows = BrowserWindow.getAllWindows().filter(
    (win) => !win.isDestroyed() && !win.webContents.isCrashed()
  )
  if (!flushed && windows.length > 0) {
    event.preventDefault()
    flushed = true
    // Then the vaults' kept indexes, which the saves may have changed, so the next launch has them (decision 696).
    void flushRendererSaves(windows)
      .then(() => Promise.all(allVaults().map((v) => v.flushKeptIndex())))
      .then(() => app.quit())
    return
  }

  for (const v of allVaults()) void v.close()
  teardownCapture()
  stopClipper()
  shutdownPlugins()
  // A block still running is a process group of our own making, and it would
  // outlive the app that has nowhere left to show its output. A notebook's
  // sessions are the same thing sitting idle: a JVM per note, waiting.
  cancelAllRuns()
  endAllSessions()
  void languageServers.stopAll()
  void stopDebugging()
  void terminals.closeAll()
})

// A second instance should focus the existing window rather than open a rival vault.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', (_event, argv) => {
    // On Windows and Linux a `stone://` link starts a second process, and the
    // URL rides in on its argv — this is the only place it can be read.
    const url = urlFromArgv(argv)
    if (url) {
      handleUrl(url)
      return
    }
    const files = markdownFromArgv(argv)
    if (files.length > 0) {
      for (const file of files) void openMarkdownFile(path.resolve(file))
      return
    }
    const [win] = BrowserWindow.getAllWindows()
    if (win) {
      if (win.isMinimized()) win.restore()
      win.focus()
    }
  })
}
