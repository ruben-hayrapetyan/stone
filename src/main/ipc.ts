import { isHeadlessControl } from './control'
import type { MatchSpan } from '@shared/replace-one'
import type { Move } from '@shared/path-move'
import { app, BrowserWindow, dialog, ipcMain, nativeTheme, shell, webContents } from 'electron'
import { openRefusal } from '@shared/attachments'
import { outsideRefusal } from '@shared/autolink'
import { errorText } from '@shared/error-text'
import { flowList } from '@shared/frontmatter'
import { AsyncLocalStorage } from 'node:async_hooks'
import fs from 'node:fs/promises'
import path from 'node:path'
import type {
  CanvasData,
  ClaudeMode,
  LibraryDoc,
  LibraryFolder,
  Priority,
  SearchOptions,
  Settings,
  Task,
  TaskStatus,
  ReplaceChange,
  MovedElsewhere,
  VaultEvent
} from '@shared/types'
import type { BlockOutput } from '@shared/output-html'
import {
  buildTaskLine,
  linesWithStatus,
  parseQuickAdd,
  setDueOnLine,
  setPriorityOnLine,
  toISODate
} from '@shared/task-syntax'
import { taskLineIn } from '@shared/task-line'
import { picturesAsFiles } from '@shared/data-pictures'
import { Vault } from './vault/store'
import { detectCloudTargets, syncAdvice } from './cloud'
import { applyThemeChrome, nativeSource, resolveTheme } from './window-chrome'
import { loadSettings, peekSettings, saveSettings, settingsFile, settingsProblem } from './settings'
import {
  forgetRecentVault,
  readVaultSettings,
  rememberOpenedVault,
  saveSettingsFor,
  settingsFor,
  vaultSettingsFile,
  watchOnly,
  watchStoneFiles
} from './vault-settings'
import { listVaultFiles, readTextFile, writeTextFile } from './text-files'
import { formatCode } from './format-code'
import { applyElsewhere } from './lsp-files'
import { Terminals } from './terminal'
import { terminalCwd } from '@shared/terminal-tabs'
import type { EditTarget, LspFileEdit } from '@shared/lsp-edits'
import { LanguageServers, type LspDoc } from './lsp'
import { DebugRun, type DebugAction } from './debug'
import { adapterCommand } from '@shared/debug-lines'
import { serverCommand } from '@shared/lsp-docs'
import os from 'node:os'
import { toAbsPath } from './vault/fs'
import {
  configureExport,
  exportHtml,
  exportMarkdown,
  exportPdf,
  exportVault,
  revealExport
} from './export'
import { configurePrintHost } from './print'
import { runImport, type ImportKind } from './import'
import { addComment, listComments, removeComment, updateComment } from './comments'
import { checkReminders, startReminders, stopReminders } from './notify'
import { toDocumentUrl, toProtocolUrl } from './protocol'
import {
  documentText,
  downloadDocument,
  importDocument,
  listDocuments,
  loadCache,
  renderablePath,
  scanLibrary,
  searchDocuments
} from './library'
import { setCaptureShortcut, setTrayEnabled } from './capture'
import * as claude from './claude'
import { objectDiagram } from './java-objects'
import { cancelRun, runCode, sendRunInput } from './run-code'
import { branchState, findRepository, headText } from './git'
import type { DisplayItem } from '@shared/display-protocol'
import {
  cancelSessionRun,
  sendSessionInput,
  listSessions,
  moveSessions,
  restartSession,
  runInSession,
  sessionPlan,
  watchSessions,
  inspectSession
} from './code-session'
import { listThemes, readTheme } from './themes'
import { createCanvas, listCanvases, listCardFiles, missingFiles, readCanvas, writeCanvas } from './canvas'
import {
  configurePluginHost,
  discoverPlugins,
  handlePluginApi,
  pluginCommands,
  reloadPlugins,
  runPluginCommand
} from './plugins'
import {
  bookmarkletSource,
  clipperRunning,
  newToken,
  startClipper,
  stopClipper,
  type ClipperHooks
} from './clipper'
import { htmlToMarkdown } from './html-markdown'
import { buildOf } from './index-build'
import {
  activeVault,
  activeWindow,
  allVaultPaths,
  allVaults,
  otherWindowsOn,
  registerWindow,
  vaultForWindow
} from './windows'
import { flushRendererSaves } from './window-flush'
import { takeCrashNotice } from './crash-recovery'
import { createLayoutKeeper, readLayout } from './layouts'
import { openProblemOf, rememberOpenProblem, vaultProblem } from './vault/check'
import { copyName } from '@shared/copy-name'
import { withoutByteOrderMark } from '@shared/line-endings'
import { patternProblem } from './vault/search-pattern'

/**
 * Which vault a handler body's bare `vault` means.
 *
 * Every window has its own `Vault` — its own note index, its own watcher — so
 * a handler cannot simply close over one shared instance the way it could
 * when there was only ever one. Rather than thread a vault argument through
 * every one of the ~150 handlers below, `vault` stays the same bare name they
 * already use; what it resolves to is carried through `AsyncLocalStorage`,
 * established once per incoming request from the window that sent it. A
 * handler's whole `async` call chain — including everything after an
 * `await` — sees the same vault it started with, even while a second window's
 * request is being handled concurrently.
 *
 * Requests that do not originate from a specific window's own IPC call — the
 * web clipper's HTTP listener, the reminder timer, a plugin command relayed
 * through the offscreen host — have no such context. Those fall back to
 * whichever window was focused most recently, which is the same resolution a
 * single-window app effectively had all along.
 */
const context = new AsyncLocalStorage<{ vault: Vault; win: BrowserWindow }>()

function requireVault(): Vault {
  const vault = context.getStore()?.vault ?? activeVault()
  if (!vault) throw new Error('No vault window is open.')
  return vault
}

/** The window a handler is running on behalf of, for dialogs and the like. */
function currentWindow(): BrowserWindow | null {
  return context.getStore()?.win ?? activeWindow() ?? BrowserWindow.getFocusedWindow()
}

const vault: Vault = new Proxy({} as Vault, {
  get(_target, prop, _receiver) {
    const real = requireVault()
    const value = Reflect.get(real as object, prop)
    return typeof value === 'function' ? value.bind(real) : value
  },
  set(_target, prop, value) {
    Reflect.set(requireVault() as object, prop, value)
    return true
  }
})

/** Every handler returns `{ ok, data }` or `{ ok: false, error }` so the renderer never sees a raw throw. */
type Reply<T> = { ok: true; data: T } | { ok: false; error: string }

export function handle<T>(channel: string, fn: (...args: never[]) => Promise<T> | T): void {
  ipcMain.handle(channel, async (event, ...args) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const winVault = win ? vaultForWindow(win.id) : undefined
    const run = (): Promise<T> | T => fn(...(args as never[]))
    try {
      const data = await (winVault && win ? context.run({ vault: winVault, win }, run) : run())
      return { ok: true, data } satisfies Reply<T>
    } catch (err) {
      return { ok: false, error: errorText(err) } satisfies Reply<T>
    }
  })
}

/** A window's vault while it is first opened, which the page waits for before it reads the vault (decision 660). */
const openings = new WeakMap<Vault, Promise<void>>()

export function vaultOpening(winVault: Vault, opening: Promise<void>): void {
  openings.set(winVault, opening)
}

/** Remember a vault just opened, and tell its windows when its own settings or comments file changes. */
export async function vaultOpened(vaultPath: string): Promise<void> {
  await rememberOpenedVault(vaultPath)
  watchStoneFiles(vaultPath, {
    settings: (changed) => {
      void readVaultSettings(changed).then(({ problem }) =>
        broadcast('settings:changed', { vaultPath: changed, problem })
      )
    },
    comments: (changed) => broadcast('comments:changed', { vaultPath: changed })
  })
  watchOnly(allVaultPaths())
}

function broadcast(channel: string, payload: unknown): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(channel, payload)
  }
}

/**
 * Tasks for the reminder scheduler, which polls on its own timer rather than
 * in response to a window's request — so at the moment it fires there may be
 * no window open yet at all (the app is still starting) or not any more (the
 * last one just closed). Neither is an error; there is simply nothing to
 * remind about.
 */
function safeAllTasks(): Task[] {
  try {
    return vault.allTasks()
  } catch {
    return []
  }
}

/** Create this window's vault, wire its events to it alone, and track it. */
let movesMade = 0

/**
 * A move one window makes, told to the other windows on its vault as it starts and as it ends. Each window has its own
 * copy of the vault and saw only the old path go: it took the note for deleted, and Save again wrote it back beside
 * the moved one. Told, it holds its saves while the move is under way and then follows it as its own (decision 627).
 */
async function movedForAll(
  kind: MovedElsewhere['kind'],
  from: string,
  act: () => Promise<{ relPath: string } | { error: string }>
): Promise<{ relPath: string }> {
  const others = vault.vaultPath ? otherWindowsOn(vault.vaultPath, currentWindow()) : []
  const id = ++movesMade
  const tell = (event: VaultEvent): void => {
    for (const win of others) if (!win.isDestroyed()) win.webContents.send('vault:event', event)
  }
  tell({ type: 'moving-elsewhere', id })
  let moved: MovedElsewhere | null = null
  try {
    const result = await act()
    if ('error' in result) throw new Error(result.error)
    moved = { kind, from, to: result.relPath }
    return result
  } finally {
    tell({ type: 'moved-elsewhere', id, moved })
  }
}

const layoutsFile = (): string => path.join(app.getPath('userData'), 'layouts.json')
const layouts = createLayoutKeeper(layoutsFile)

/** This build of Stone, named by its version and main's code, which a kept index must match (decision 696). */
let thisBuild: string | null = null

export function createWindowVault(win: BrowserWindow): Vault {
  const winVault = new Vault()
  thisBuild ??= buildOf(__dirname, app.getVersion())
  winVault.keepIndexIn(path.join(app.getPath('userData'), 'index-cache'), thisBuild)
  const windowId = win.id
  win.on('closed', () => layouts.closed(windowId, winVault.vaultPath))
  winVault.snapshotsEnabled = peekSettings().snapshotsEnabled
  winVault.on('vault-event', (event) => {
    if (!win.isDestroyed()) win.webContents.send('vault:event', event)
  })
  registerWindow(win, winVault)
  return winVault
}

/**
 * Set by `main/index.ts` once it has a `createWindow`, so `app:newWindow` can
 * open one without an import cycle back to the module that calls `registerIpc`.
 */
let openNewWindow: ((vaultPath: string | null) => Promise<void>) | null = null

/** The block being debugged; one at a time, as in VS Code's single debug session. */
let debugging: { id: string; run: DebugRun } | null = null

export async function stopDebugging(): Promise<void> {
  const current = debugging
  debugging = null
  await current?.run.stop()
}

/** One set of language servers for the app; each window's notes are told only of their own vault's problems by path. */
/** The terminal panel's shells (decision 104), each sending to the window that opened it. */
export const terminals = new Terminals({
  data: (owner, id, data) => webContents.fromId(owner)?.send('terminal:data', { id, data }),
  exit: (owner, id, code) => webContents.fromId(owner)?.send('terminal:exit', { id, code })
})

export const languageServers = new LanguageServers({
  diagnostics: (notePath, langId, items, part) => broadcast('lsp:diagnostics', { notePath, langId, part, items }),
  problem: (langId, message) => broadcast('lsp:problem', { langId, message })
})

export function setNewWindowHandler(fn: (vaultPath: string | null) => Promise<void>): void {
  openNewWindow = fn
}

/**
 * What the clipper is allowed to do to the vault.
 *
 * Deliberately two narrow operations rather than a general write: the listener
 * is the least trusted thing in the process, so it gets a verb, not a path.
 */
const clipperHooks: ClipperHooks = {
  async saveClip(clip) {
    const settings = await settingsFor(vault.vaultPath)
    // A picture the page held in its address is written as a file, as a pasted one is (decision 499).
    const markdown = await picturesAsFiles(clip.markdown, async (base64, name) => {
      const saved = await vault.saveAttachment(settings.attachmentsFolder, Buffer.from(base64, 'base64'), name)
      if ('error' in saved) throw new Error(saved.error)
      return saved.relPath
    })
    const frontmatter = [
      '---',
      `date: ${toISODate(new Date())}`,
      ...(clip.url ? [`source: ${clip.url}`] : []),
      ...(clip.tags.length > 0 ? [`tags: ${flowList(clip.tags)}`] : []),
      '---',
      '',
      markdown,
      ''
    ].join('\n')

    const created = await vault.createNote(settings.clipFolder, clip.title, frontmatter)
    if ('error' in created) throw new Error(created.error)
    broadcast('vault:event', { type: 'reindexed', count: 1 })
    return created.relPath
  },

  async saveTask(text) {
    const settings = await settingsFor(vault.vaultPath)
    // "This week" and "next week" fall by the week's first day in Settings, which nothing read (decision 676).
    const parsed = parseQuickAdd(text, new Date(), { weekStartsOn: settings.weekStartsOn })
    const line = buildTaskLine(parsed)
    const result = await vault.appendTask(settings.inboxFolder, line)
    if ('error' in result) throw new Error(result.error)
    broadcast('vault:event', { type: 'reindexed', count: 1 })
    return result.relPath
  }
}

export function registerIpc(): void {
  configurePluginHost({
    readNote: async (relPath) => (await vault.getNote(relPath))?.content ?? null,
    writeNote: async (relPath, content) => {
      const result = await vault.saveNote(relPath, content)
      if (!result.ok) throw new Error(result.error)
    },
    listNotes: () => vault.listNotes().map((n) => ({ relPath: n.relPath, title: n.title })),
    notice: (message) =>
      broadcast('vault:event', { type: 'reminder', title: 'Plugin', body: message, relPath: null }),
    onCommandsChanged: (commands) => broadcast('plugins:commands', commands),
    preloadPath: path.join(__dirname, '../preload/plugin-host.js'),
    loadHost: async (win) => {
      const devUrl = process.env.ELECTRON_RENDERER_URL
      if (devUrl) await win.loadURL(`${devUrl}/plugin-host.html`)
      else await win.loadFile(path.join(__dirname, '../renderer/plugin-host.html'))
    }
  })

  configurePrintHost({
    preloadPath: path.join(__dirname, '../preload/print.js'),
    loadPage: async (win) => {
      const devUrl = process.env.ELECTRON_RENDERER_URL
      if (devUrl) await win.loadURL(`${devUrl}/print.html`)
      else await win.loadFile(path.join(__dirname, '../renderer/print.html'))
    }
  })

  configureExport({
    findFile: (place, attachmentsFolder) => vault.embeddedFile(place, attachmentsFolder),
    readEmbed: async (target) => {
      const relPath = vault.resolveLink(target)
      return relPath ? ((await vault.getNote(relPath))?.content ?? null) : null
    },
    vaultName: () => (vault.vaultPath ? path.basename(vault.vaultPath) : 'Stone')
  })


  void loadSettings().then(async (settings) => {
    // The library is scanned in the background: extraction reads whole files,
    // and a first run over a large document folder takes long enough that
    // doing it before the window paints would look like a hang.
    if (settings.libraryFolders.length > 0) {
      await loadCache()
      void scanLibrary(settings.libraryFolders)
        .then((found) => broadcast('library:scanned', found))
        .catch(() => undefined)
    }

    // The clipper was left on, so bring it back up. A port already in use is
    // reported rather than retried — something else owns it, and silently
    // moving to another port would break the bookmarklet the user installed.
    if (settings.clipperEnabled && settings.clipperToken) {
      void startClipper(settings.clipperPort, settings.clipperToken, clipperHooks).catch(
        (err: Error) => {
          broadcast('vault:event', {
            type: 'reminder',
            title: 'Web clipper',
            body: `Could not listen on port ${settings.clipperPort}: ${err.message}`,
            relPath: null
          })
        }
      )
    }

    startReminders(
      { tasks: safeAllTasks },
      () => ({
        enabled: settings.remindersEnabled,
        leadMinutes: settings.reminderLeadMinutes
      }),
      (payload) => broadcast('vault:event', { type: 'reminder', ...payload })
    )
  })

  // ------------------------------------------------------------- settings

  handle('settings:get', () => settingsFor(vault.vaultPath))
  handle('app:takeCrashNotice', () => takeCrashNotice(currentWindow()))

  handle('settings:vaultProblem', async () => (vault.vaultPath ? (await readVaultSettings(vault.vaultPath)).problem : null))
  handle('settings:vaultKeys', async () => (vault.vaultPath ? Object.keys((await readVaultSettings(vault.vaultPath)).values) : []))
  handle('settings:forgetRecentVault', (vaultPath: string) => forgetRecentVault(vaultPath))

  handle('settings:problem', async () => {
    await loadSettings()
    return settingsProblem()?.message ?? null
  })
  handle('settings:set', async (patch: Partial<Settings>) => {
    const next = await saveSettingsFor(vault.vaultPath, patch)
    if (patch.snapshotsEnabled !== undefined) {
      for (const v of allVaults()) v.snapshotsEnabled = patch.snapshotsEnabled
    }
    if (patch.remindersEnabled !== undefined || patch.reminderLeadMinutes !== undefined) {
      stopReminders()
      startReminders(
        { tasks: safeAllTasks },
        () => ({ enabled: next.remindersEnabled, leadMinutes: next.reminderLeadMinutes }),
        (payload) => broadcast('vault:event', { type: 'reminder', ...payload })
      )
    }
    if (patch.theme) {
      nativeTheme.themeSource = nativeSource(patch.theme)
      // The system draws the caption buttons, so the renderer cannot restyle
      // them — main has to repaint the overlay whenever the theme flips.
      applyThemeChrome(resolveTheme(patch.theme))
    }
    return next
  })

  // ---------------------------------------------------------------- vault

  handle('vault:cloudTargets', async () => {
    const targets = await detectCloudTargets()
    return targets.map((t) => ({ ...t, advice: syncAdvice(t) }))
  })

  handle('vault:choose', async () => {
    const win = currentWindow()
    const result = win
      ? await dialog.showOpenDialog(win, {
          title: 'Choose a folder for your vault',
          properties: ['openDirectory', 'createDirectory'],
          buttonLabel: 'Use this folder'
        })
      : await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'] })
    return result.canceled ? null : result.filePaths[0]
  })

  handle('vault:open', async (vaultPath: string, create?: boolean) => {
    // Only a folder Stone was asked to make may be missing; a recent vault that has gone is said, not made again.
    const problem = create === true ? null : await vaultProblem(vaultPath)
    if (problem) throw new Error(problem)
    // A save still waiting in the window's autosave timer would otherwise land
    // in the new vault, under the old note's path.
    const win = currentWindow()
    if (win) await flushRendererSaves([win])
    await vault.open(vaultPath)
    rememberOpenProblem(requireVault(), null)
    await vaultOpened(vaultPath)
    // Plugins live inside the vault, so opening one is what makes them exist.
    // A failure here is the plugin's problem, not the vault's — it is reported
    // per plugin in the manager rather than aborting the open.
    const settings = await settingsFor(vault.vaultPath)
    if (settings.enabledPlugins.length > 0) {
      void reloadPlugins(vaultPath, settings.enabledPlugins).catch(() => undefined)
    }
    return { vaultPath, stats: vault.stats() }
  })

  /**
   * What this specific window has open, not "the" vault — there can be
   * several now. Asked once at boot, and again after `vault:open` reloads
   * the window, so the renderer never has to guess from global settings.
   */
  handle('vault:currentPath', async () => {
    await openings.get(requireVault())
    return { vaultPath: vault.vaultPath, problem: openProblemOf(requireVault()) }
  })

  // The tabs and splits this window's vault had open, to bring back when it opens again.
  handle('layout:get', () => (vault.vaultPath ? readLayout(layoutsFile(), vault.vaultPath) : null))
  handle('layout:set', (layout: unknown) => {
    const win = context.getStore()?.win
    if (vault.vaultPath && win) layouts.write(win.id, vault.vaultPath, layout)
  })

  handle('vault:reindex', async () => {
    await vault.reindex()
    // Folders too: the index is rebuilt when the tree looks wrong (decision 163).
    await vault.refreshFolders()
    return vault.stats()
  })

  handle('vault:stats', () => vault.stats())
  handle('vault:changesSince', (mark: number | null) => vault.changesSince(mark))
  handle('vault:graph', () => vault.graph())
  handle('vault:localGraph', (relPath: string, depth?: number) =>
    vault.localGraph(relPath, depth ?? 1)
  )
  handle('vault:tags', () => vault.tagCounts())
  handle('vault:activity', () => vault.activityByDay())

  handle('vault:revealInFolder', (relPath: string) => {
    if (!vault.vaultPath) throw new Error('No vault is open.')
    shell.showItemInFolder(toAbsPath(vault.vaultPath, relPath))
    return true
  })

  // ---------------------------------------------------------------- notes

  handle('notes:list', () => vault.listNotes())
  handle('notes:get', (relPath: string) => vault.getNote(relPath))
  handle('notes:hash', (relPath: string) => vault.getHash(relPath))
  handle('notes:convertToUtf8', (relPath: string) => vault.convertToUtf8(relPath))

  handle('notes:save', async (relPath: string, content: string, expectedHash?: string) => {
    const result = await vault.saveNote(relPath, content, expectedHash)
    if (!result.ok) throw new Error(result.error)
    return { hash: result.hash }
  })

  handle('notes:create', async (folder: string, title: string, content?: string) => {
    const result = await vault.createNote(folder, title, content)
    if ('error' in result) throw new Error(result.error)
    return result
  })

  handle('notes:delete', (relPath: string) => vault.deleteNote(relPath))

  handle('notes:rename', (relPath: string, title: string) =>
    movedForAll('note', relPath, () => vault.renameNote(relPath, title))
  )

  handle('notes:backlinks', (relPath: string) => vault.backlinks(relPath))
  handle('notes:problems', (savedViews: string[]) => vault.problems(Array.isArray(savedViews) ? savedViews.map(String) : []))
  handle('notes:mentions', (relPath: string) => vault.unlinkedMentions(relPath))
  handle('notes:linkedMentions', (relPath: string) => vault.linkedMentions(relPath))

  handle('notes:move', (relPath: string, folder: string) =>
    movedForAll('note', relPath, () => vault.moveNote(relPath, folder))
  )

  handle('notes:duplicate', async (relPath: string) => {
    const note = await vault.getNote(relPath)
    if (!note) throw new Error('That note is no longer in the vault.')
    const folder = relPath.includes('/') ? relPath.slice(0, relPath.lastIndexOf('/')) : ''
    // Named after the file, as the tree shows it; the heading can say anything.
    const name = relPath.slice(relPath.lastIndexOf('/') + 1).replace(/\.md$/i, '')
    const result = await vault.createNote(folder, copyName(name), note.content)
    if ('error' in result) throw new Error(result.error)
    return result
  })

  /** Where a `[[Note#Heading]]` should land once the note is open. */
  handle('notes:resolveLink', (target: string) => {
    const parts = Vault.splitTarget(target)
    const relPath = vault.resolveLink(parts.name)
    if (!relPath) return null
    return { relPath, line: vault.anchorLine(relPath, parts.heading, parts.block) }
  })

  // ------------------------------------------------------------- templates

  handle('templates:list', async () => {
    const settings = await settingsFor(vault.vaultPath)
    return vault.templates(settings.templateFolder)
  })

  handle('templates:create', async (title: string, templateRelPath: string, folder?: string) => {
    const settings = await settingsFor(vault.vaultPath)
    const result = await vault.createFromTemplate(
      folder ?? settings.inboxFolder,
      title,
      templateRelPath
    )
    if ('error' in result) throw new Error(result.error)
    return result
  })

  // --------------------------------------------------------------- folders

  handle('folders:list', () => vault.folders())

  handle('folders:create', async (relPath: string) => {
    const result = await vault.createFolder(relPath)
    if ('error' in result) throw new Error(result.error)
    return result
  })

  handle('folders:rename', (relPath: string, name: string) =>
    movedForAll('folder', relPath, () => vault.renameFolder(relPath, name))
  )

  handle('folders:move', (fromRel: string, toRel: string) =>
    movedForAll('folder', fromRel, () => vault.movePath(fromRel, toRel))
  )

  /** The folder's defining note, written the first time it is asked for. */
  handle('folders:note', async (relPath: string) => {
    const result = await vault.ensureFolderNote(relPath)
    if ('error' in result) throw new Error(result.error)
    return result
  })

  handle('folders:contents', (relPath: string) => vault.folderContents(relPath))

  handle('folders:delete', async (relPath: string) => {
    const result = await vault.deleteFolder(relPath)
    if (!result.ok) throw new Error(result.error ?? 'That folder could not be moved to the trash.')
    return { trashed: result.trashed ?? null }
  })

  // ----------------------------------------------------------------- trash

  handle('trash:list', () => vault.trash())

  /** A yes-or-no question before something hard to take back, asked the way the OS asks it. */
  handle('dialog:confirm', async (options: { message: string; detail?: string; confirmLabel: string }) => {
    const win = currentWindow()
    const box: Electron.MessageBoxOptions = {
      type: 'warning',
      message: options.message,
      detail: options.detail,
      buttons: [options.confirmLabel, 'Cancel'],
      defaultId: 0,
      cancelId: 1
    }
    const { response } = win ? await dialog.showMessageBox(win, box) : await dialog.showMessageBox(box)
    return response === 0
  })

  handle('trash:restore', async (relPath: string) => {
    const settings = await settingsFor(vault.vaultPath)
    const result = await vault.restore(relPath, settings.inboxFolder)
    if ('error' in result) throw new Error(result.error)
    return result
  })

  handle('trash:empty', () => vault.emptyTrash())

  handle('trash:preview', (relPath: string) => vault.previewTrash(relPath))

  // ------------------------------------------------------------------- git

  // Nothing runs git until the user has allowed this repository (decision 98).
  const repositoryOf = async (): Promise<{ dir: string; repository: string | null; allowed: boolean } | null> => {
    const dir = vault.vaultPath
    if (!dir) return null
    const repository = await findRepository(dir)
    return { dir, repository, allowed: repository !== null && peekSettings().gitRepositories.includes(repository) }
  }
  handle('git:state', async () => {
    const found = await repositoryOf()
    if (!found) return { repository: null, allowed: false, branch: null }
    return { repository: found.repository, allowed: found.allowed, branch: found.allowed ? await branchState(found.dir) : null }
  })
  handle('git:headText', async (relPath: string) => {
    const found = await repositoryOf()
    return found?.allowed ? headText(found.dir, relPath) : null
  })

  // ------------------------------------------------------------- snapshots

  handle('snapshots:list', (relPath: string) => vault.snapshots(relPath))
  handle('snapshots:read', (relPath: string, id: string) => vault.snapshot(relPath, id))

  handle('snapshots:restore', async (relPath: string, id: string) => {
    const body = await vault.snapshot(relPath, id)
    if (body === null) throw new Error('That version is no longer available.')
    const result = await vault.saveNote(relPath, body)
    if (!result.ok) throw new Error(result.error)
    return { hash: result.hash }
  })

  // --------------------------------------------------------------- backups

  handle('backups:list', (relPath: string) => vault.backups(relPath))
  handle('backups:read', (relPath: string, id: string) => vault.backup(relPath, id))

  handle('backups:restore', async (relPath: string, id: string) => {
    const body = await vault.backup(relPath, id)
    if (body === null) throw new Error('That backup is no longer available.')
    const result = await vault.saveNote(relPath, body)
    if (!result.ok) throw new Error(result.error)
    return { hash: result.hash }
  })

  // ----------------------------------------------------------- attachments

  handle('attachments:save', async (data: Uint8Array, name: string) => {
    const settings = await settingsFor(vault.vaultPath)
    const result = await vault.saveAttachment(settings.attachmentsFolder, data, name)
    if ('error' in result) throw new Error(result.error)
    return result
  })

  /** Turn a vault-relative path into a URL the renderer is allowed to load. */
  handle('attachments:url', (relPath: string) => toProtocolUrl(relPath))

  /**
   * Open an embedded file in whatever app owns it.
   *
   * An embedded PDF is a figure, not a reader — sooner or later the reader
   * wants the whole document. The path is resolved and checked against the
   * vault the same way every other write is, so a crafted `../` in a note
   * cannot make Stone launch something outside it.
   */
  handle('attachments:open', async (written: string, byName = false, orElse: string | null = null) => {
    if (!vault.vaultPath) throw new Error('No vault is open.')
    const { attachmentsFolder } = await settingsFor(vault.vaultPath)
    const relPath = await vault.embeddedFile({ path: written, byName, orElse }, attachmentsFolder)
    const absolute = toAbsPath(vault.vaultPath, relPath)
    const root = path.resolve(vault.vaultPath)
    if (absolute !== root && !absolute.startsWith(root + path.sep)) {
      throw new Error('That file is outside the vault.')
    }
    // The file a link names, and the one it is behind a symbolic link, so `pic.png` cannot stand for a script.
    const refusal = openRefusal(relPath)
    if (refusal) throw new Error(refusal)
    const real = await fs.realpath(absolute).catch(() => null)
    if (!real) throw new Error(`There is no "${path.basename(relPath)}" in the vault.`)
    const behind = openRefusal(path.basename(real))
    if (behind) throw new Error(behind)
    const failure = await shell.openPath(absolute)
    if (failure) throw new Error(failure)
    return true
  })

  handle('attachments:pick', async () => {
    const settings = await settingsFor(vault.vaultPath)
    const win = currentWindow()
    const options: Electron.OpenDialogOptions = {
      title: 'Insert a file',
      properties: ['openFile', 'multiSelections']
    }
    const picked = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options)
    if (picked.canceled) return []

    // Each file on its own: one that could not be read stopped the rest with no word, and one that could not be
    // saved was left out silently. The others are embedded, and each one left out is named (decision 471).
    const added: { relPath: string; markdown: string }[] = []
    const failed: { name: string; error: string }[] = []
    for (const file of picked.filePaths) {
      const name = path.basename(file)
      const saved = await fs
        .readFile(file)
        .then((data) => vault.saveAttachment(settings.attachmentsFolder, data, name))
        .catch((err: Error) => ({ error: err.message }))
      if ('error' in saved) failed.push({ name, error: saved.error })
      else added.push(saved)
    }
    return { added, failed }
  })

  // ---------------------------------------------------------- properties

  handle('vault:properties', () => vault.properties())
  handle('vault:relations', () => vault.relations())

  handle('tags:rename', (from: string, to: string) => vault.renameTag(from, to))

  // ------------------------------------------------------------- comments

  handle('comments:list', (relPath: string) => {
    if (!vault.vaultPath) return []
    return listComments(vault.vaultPath, relPath)
  })

  handle('comments:add', (relPath: string, anchor: string, body: string) => {
    if (!vault.vaultPath) throw new Error('No vault is open.')
    return addComment(vault.vaultPath, relPath, anchor, body)
  })

  handle('comments:update', (id: string, patch: { body?: string; resolved?: boolean }) => {
    if (!vault.vaultPath) throw new Error('No vault is open.')
    return updateComment(vault.vaultPath, id, patch)
  })

  handle('comments:remove', (id: string) => {
    if (!vault.vaultPath) throw new Error('No vault is open.')
    return removeComment(vault.vaultPath, id)
  })

  // --------------------------------------------------------------- export

  handle('export:markdown', async (relPath: string) => {
    const note = await vault.getNote(relPath)
    if (!note) throw new Error('That note is no longer in the vault.')
    return exportMarkdown(note)
  })

  handle('export:html', async (relPath: string, outputs: BlockOutput[] = []) => {
    const note = await vault.getNote(relPath)
    if (!note) throw new Error('That note is no longer in the vault.')
    return exportHtml(note, vault.vaultPath, outputs)
  })

  handle('export:pdf', async (relPath: string, outputs: BlockOutput[] = []) => {
    const note = await vault.getNote(relPath)
    if (!note) throw new Error('That note is no longer in the vault.')
    const settings = await settingsFor(vault.vaultPath)
    return exportPdf(note, {
      pageSize: settings.pdfPageSize,
      margin: settings.pdfMargin,
      coverPage: settings.pdfCoverPage,
      toc: settings.pdfToc,
      headerFooter: settings.pdfHeaderFooter,
      author: settings.pdfAuthor
    }, outputs)
  })

  handle('export:vault', () => {
    if (!vault.vaultPath) throw new Error('No vault is open.')
    return exportVault(vault.vaultPath)
  })

  handle('export:reveal', async (filePath: string) => {
    await revealExport(filePath)
    return true
  })

  handle('import:run', async (kind: ImportKind, destination: string) => {
    if (!vault.vaultPath) throw new Error('No vault is open.')
    const settings = await settingsFor(vault.vaultPath)
    const result = await runImport(
      kind,
      vault.vaultPath,
      destination,
      settings.attachmentsFolder
    )
    if (result) await vault.reindex()
    return result
  })

  // -------------------------------------------------- capture and clipper

  handle('capture:setShortcut', async (chord: string | null) => {
    const ok = setCaptureShortcut(chord)
    // Store it either way: a chord another app has claimed is still the user's
    // choice, and it may well be free the next time Stone starts.
    await saveSettings({ captureShortcut: chord })
    return { ok }
  })

  handle('capture:setTray', async (enabled: boolean) => {
    setTrayEnabled(enabled)
    await saveSettings({ trayEnabled: enabled })
    return true
  })

  handle('paste:markdown', async (html: string) => htmlToMarkdown(String(html)))

  handle('clipper:status', async () => {
    const settings = await settingsFor(vault.vaultPath)
    return {
      running: clipperRunning(),
      port: settings.clipperPort,
      bookmarklet: settings.clipperToken
        ? bookmarkletSource(settings.clipperPort, settings.clipperToken)
        : ''
    }
  })

  handle('clipper:setEnabled', async (enabled: boolean) => {
    const settings = await settingsFor(vault.vaultPath)
    if (!enabled) {
      stopClipper()
      await saveSettings({ clipperEnabled: false })
      return { running: false, bookmarklet: '' }
    }
    // First time on, mint a token. Reusing an empty one would leave the
    // listener effectively open to any page that finds the port.
    const token = settings.clipperToken || newToken()
    await startClipper(settings.clipperPort, token, clipperHooks)
    await saveSettings({ clipperEnabled: true, clipperToken: token })
    return {
      running: true,
      bookmarklet: bookmarkletSource(settings.clipperPort, token)
    }
  })

  handle('clipper:regenerateToken', async () => {
    const settings = await settingsFor(vault.vaultPath)
    const token = newToken()
    await saveSettings({ clipperToken: token })
    if (settings.clipperEnabled) await startClipper(settings.clipperPort, token, clipperHooks)
    return { bookmarklet: bookmarkletSource(settings.clipperPort, token) }
  })

  // ---------------------------------------------------------------- library

  handle('library:list', () => listDocuments())

  /**
   * Walk the watched folders and rebuild the index.
   *
   * Shared by the Rescan button and by adding a folder, because "the folder is
   * in settings" and "its documents are in the list" have to happen together —
   * a folder that is watched but unscanned looks to the user like nothing
   * happened at all.
   */
  const runScan = async (): Promise<LibraryDoc[]> => {
    const settings = await settingsFor(vault.vaultPath)
    const found = await scanLibrary(settings.libraryFolders)

    // `copy` folders bring anything new into the vault. Done after the scan so
    // extraction has already run against the original, and the copy inherits
    // the cached result rather than being read a second time.
    if (vault.vaultPath) {
      for (const folder of settings.libraryFolders.filter((f) => f.mode === 'copy')) {
        for (const doc of found.filter((d) => d.folderId === folder.id && !d.evicted)) {
          try {
            await importDocument(vault.vaultPath, settings.attachmentsFolder, doc.path)
          } catch {
            // One document that will not copy should not stop the rest.
          }
        }
      }
    }
    return found
  }

  handle('library:scan', () => runScan())

  handle('library:search', (query: string) => searchDocuments(query))
  handle('library:text', (id: string) => documentText(id))

  handle('library:url', (absPath: string) => toDocumentUrl(absPath))

  /** The URL a viewer should load. Null when there is nothing renderable. */
  handle('library:renderUrl', async (id: string) => {
    const file = await renderablePath(id)
    return file ? toDocumentUrl(file) : null
  })

  handle('library:download', async (absPath: string) => {
    const settings = await settingsFor(vault.vaultPath)
    const resolved = path.resolve(absPath)
    const inWatched = settings.libraryFolders.some((f) => {
      const root = path.resolve(f.path)
      return resolved === root || resolved.startsWith(root + path.sep)
    })
    if (!inWatched) throw new Error('That file is outside your watched folders.')

    await downloadDocument(resolved)
    return scanLibrary(settings.libraryFolders)
  })

  /**
   * Both of these hand a path to the operating system, and the path can come
   * from note content — a `[link](file://…)` anyone could have written or
   * synced in. So neither trusts its argument: a path is only opened when it
   * sits inside a folder the user added to the library, or inside the vault.
   * Without this, a crafted link is an instruction to launch anything on disk.
   */
  const assertOpenable = async (absPath: string): Promise<string> => {
    const settings = await settingsFor(vault.vaultPath)
    const resolved = path.resolve(absPath)
    const roots = [
      ...settings.libraryFolders.map((f) => f.path),
      ...(vault.vaultPath ? [vault.vaultPath] : [])
    ]
    const allowed = roots.some((root) => {
      const resolvedRoot = path.resolve(root)
      return resolved === resolvedRoot || resolved.startsWith(resolvedRoot + path.sep)
    })
    if (!allowed) throw new Error('That file is outside your vault and watched folders.')
    return resolved
  }

  handle('library:reveal', async (absPath: string) => {
    shell.showItemInFolder(await assertOpenable(absPath))
    return true
  })

  handle('library:open', async (absPath: string) => {
    // Hands the document to whichever app owns it, which is the only thing
    // that can actually edit one.
    await shell.openPath(await assertOpenable(absPath))
    return true
  })

  /**
   * Add a folder to the library.
   *
   * Main is the only writer here. It picks the folder, saves it, scans it and
   * pushes the documents out — so a caller only has to take the settings back.
   * Having the renderer save the list too was how a folder could be added
   * twice, or added and then never read.
   */
  handle('library:addFolder', async (mode: 'index' | 'copy') => {
    const win = currentWindow()
    const options: Electron.OpenDialogOptions = {
      title: 'Choose a folder of documents',
      buttonLabel: 'Watch this folder',
      properties: ['openDirectory', 'createDirectory']
    }
    const picked = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options)
    if (picked.canceled || picked.filePaths.length === 0) return null

    const chosen = path.resolve(picked.filePaths[0])
    const settings = await settingsFor(vault.vaultPath)

    // A folder already watched, or sitting inside one, would be scanned twice
    // and listed twice — with two ids, so removing one would not remove it.
    const clash = settings.libraryFolders.find((f) => {
      const root = path.resolve(f.path)
      return chosen === root || chosen.startsWith(root + path.sep)
    })
    if (clash) {
      throw new Error(
        chosen === path.resolve(clash.path)
          ? `${clash.label} is already in your library.`
          : `That folder is already covered by ${clash.label}.`
      )
    }

    const folder: LibraryFolder = {
      id: `lib-${Date.now().toString(36)}`,
      path: chosen,
      label: path.basename(chosen) || chosen,
      mode
    }

    const libraryFolders = [...settings.libraryFolders, folder]
    await saveSettingsFor(vault.vaultPath, { libraryFolders })

    // The cache is only loaded at boot when there was already a folder to
    // scan, so the very first one added has to load it before scanning.
    if (settings.libraryFolders.length === 0) await loadCache()
    broadcast('library:scanned', await runScan())

    return { folder, libraryFolders }
  })

  handle('library:removeFolder', async (id: string) => {
    const settings = await settingsFor(vault.vaultPath)
    const libraryFolders = settings.libraryFolders.filter((f) => f.id !== id)
    await saveSettingsFor(vault.vaultPath, { libraryFolders })
    broadcast('library:scanned', await scanLibrary(libraryFolders))
    return libraryFolders
  })

  // ----------------------------------------------------------------- canvas

  handle('canvas:list', () => {
    if (!vault.vaultPath) return []
    return listCanvases(vault.vaultPath)
  })

  handle('canvas:cardFiles', () => (vault.vaultPath ? listCardFiles(vault.vaultPath) : []))

  handle('canvas:read', (relPath: string) => {
    if (!vault.vaultPath) throw new Error('No vault is open.')
    return readCanvas(vault.vaultPath, relPath)
  })

  handle('canvas:write', async (relPath: string, data: CanvasData, base?: CanvasData) => {
    if (!vault.vaultPath) throw new Error('No vault is open.')
    return writeCanvas(vault.vaultPath, relPath, data, base)
  })

  handle('canvas:create', async (folder: string, name: string) => {
    if (!vault.vaultPath) throw new Error('No vault is open.')
    return createCanvas(vault.vaultPath, folder, name)
  })

  handle('canvas:missing', async (files: string[]) =>
    vault.vaultPath && Array.isArray(files) ? missingFiles(vault.vaultPath, files.map(String)) : []
  )

  handle('canvas:move', (from: string, to: string) => movedForAll('note', from, () => vault.movePath(from, to)))

  // Into the vault trash, as a note goes, where it was deleted for good (decision 578).
  handle('canvas:delete', (relPath: string) => vault.deleteFile(relPath))

  // ------------------------------------------------- themes and snippets

  handle('vault:themes', async () => {
    if (!vault.vaultPath) return []
    const settings = await settingsFor(vault.vaultPath)
    return listThemes(vault.vaultPath, settings.themeFolder)
  })

  handle('vault:themeCss', async (relPath?: string | null) => {
    if (!vault.vaultPath) return ''
    const settings = await settingsFor(vault.vaultPath)
    // A name comes from the theme picker previewing; readTheme keeps it inside the vault.
    return readTheme(vault.vaultPath, relPath === undefined ? settings.activeTheme : relPath)
  })

  // ---------------------------------------------------------------- plugins

  handle('plugins:list', async () => {
    if (!vault.vaultPath) return []
    const settings = await settingsFor(vault.vaultPath)
    return discoverPlugins(vault.vaultPath, settings.enabledPlugins)
  })

  handle('plugins:setEnabled', async (id: string, enabled: boolean) => {
    if (!vault.vaultPath) throw new Error('No vault is open.')
    const settings = await settingsFor(vault.vaultPath)
    const enabledPlugins = enabled
      ? [...new Set([...settings.enabledPlugins, id])]
      : settings.enabledPlugins.filter((p) => p !== id)
    await saveSettingsFor(vault.vaultPath, { enabledPlugins })
    return reloadPlugins(vault.vaultPath, enabledPlugins)
  })

  handle('plugins:reload', async () => {
    if (!vault.vaultPath) throw new Error('No vault is open.')
    const settings = await settingsFor(vault.vaultPath)
    return reloadPlugins(vault.vaultPath, settings.enabledPlugins)
  })

  handle('plugins:commands', () => pluginCommands())

  handle('plugins:run', (pluginId: string, commandId: string) => {
    runPluginCommand(pluginId, commandId)
    return true
  })

  /** The host's one way out. Everything it asks for is checked in `plugins.ts`. */
  ipcMain.handle('plugin-host:api', async (_event, pluginId: string, method: string, args: unknown[]) => {
    try {
      return { ok: true, data: await handlePluginApi(pluginId, method, args) }
    } catch (err) {
      return { ok: false, error: errorText(err) }
    }
  })

  ipcMain.on('plugin-host:failed', (_event, pluginId: string, message: string) => {
    broadcast('vault:event', {
      type: 'reminder',
      title: `Plugin ${pluginId}`,
      body: message,
      relPath: null
    })
  })

  // --------------------------------------------------------- css snippets

  /** Read the user's CSS snippets so the renderer can inject them. */
  handle('vault:cssSnippets', async () => {
    if (!vault.vaultPath) return []
    const settings = await settingsFor(vault.vaultPath)
    const out: { name: string; css: string }[] = []
    for (const relPath of settings.cssSnippets) {
      try {
        const absPath = toAbsPath(vault.vaultPath, relPath)
        // Snippets are vault files like any other, so the same guard applies.
        if (!absPath.startsWith(path.resolve(vault.vaultPath))) continue
        out.push({ name: relPath, css: withoutByteOrderMark(await fs.readFile(absPath, 'utf8')) })
      } catch {
        // A snippet that has been deleted simply stops applying.
      }
    }
    return out
  })

  handle('vault:pickCssSnippet', async () => {
    if (!vault.vaultPath) throw new Error('No vault is open.')
    const win = currentWindow()
    const options: Electron.OpenDialogOptions = {
      title: 'Choose a CSS snippet inside the vault',
      defaultPath: vault.vaultPath,
      properties: ['openFile'],
      filters: [{ name: 'CSS', extensions: ['css'] }]
    }
    const picked = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options)
    if (picked.canceled || picked.filePaths.length === 0) return null

    const chosen = path.resolve(picked.filePaths[0])
    const root = path.resolve(vault.vaultPath)
    if (!chosen.startsWith(root + path.sep)) {
      throw new Error('CSS snippets have to live inside the vault so they sync with it.')
    }
    return path.relative(root, chosen).split(path.sep).join('/')
  })

  handle('notes:replaceLine', async (relPath: string, line: number, text: string) => {
    const result = await vault.replaceLine(relPath, line, text)
    if (!result.ok) throw new Error(result.error ?? 'Could not update that line.')
    return true
  })

  // ---------------------------------------------------------------- tasks

  handle('tasks:all', () => vault.allTasks())

  /**
   * Completing a repeating task leaves the next one behind rather than ending
   * the series — the whole point of a repeat is that it comes back.
   */
  handle('tasks:setStatus', async (relPath: string, indexed: number, status: TaskStatus, raw?: string) => {
    const note = await vault.getNote(relPath)
    if (!note) throw new Error('That note is no longer in the vault.')
    const lines = note.content.split('\n')
    // Found by its text near where it was indexed, since typing saved just before can move it (decision 466).
    const line = raw === undefined ? indexed : (taskLineIn(lines, indexed, raw) ?? -1)
    if (line < 0 || line >= lines.length) throw new Error('That task has moved. Reload the note.')

    const changed = linesWithStatus(lines[line], status)
    lines.splice(line, 1, ...changed)

    const result = await vault.saveNote(relPath, lines.join('\n'))
    if (!result.ok) throw new Error(result.error)
    return { repeated: changed.length > 1 }
  })

  handle('tasks:setPriority', async (relPath: string, line: number, priority: Priority) => {
    const note = await vault.getNote(relPath)
    if (!note) throw new Error('That note is no longer in the vault.')
    const lines = note.content.split('\n')
    if (line < 0 || line >= lines.length) throw new Error('That task has moved. Reload the note.')
    lines[line] = setPriorityOnLine(lines[line], priority)
    const result = await vault.saveNote(relPath, lines.join('\n'))
    if (!result.ok) throw new Error(result.error)
    return true
  })

  handle('tasks:checkReminders', async () => {
    const settings = await settingsFor(vault.vaultPath)
    await checkReminders(
      { tasks: safeAllTasks },
      { enabled: settings.remindersEnabled, leadMinutes: settings.reminderLeadMinutes },
      (payload) => broadcast('vault:event', { type: 'reminder', ...payload })
    )
    return true
  })

  handle('tasks:setDue', async (relPath: string, line: number, due: string | null) => {
    const note = await vault.getNote(relPath)
    if (!note) throw new Error('That note is no longer in the vault.')
    const lines = note.content.split('\n')
    if (line < 0 || line >= lines.length) throw new Error('That task has moved. Reload the note.')
    lines[line] = setDueOnLine(lines[line], due)
    const result = await vault.saveNote(relPath, lines.join('\n'))
    if (!result.ok) throw new Error(result.error)
    return true
  })

  // --------------------------------------------------------------- search

  handle('search:query', (query: string, options?: SearchOptions) => vault.search(query, options))

  // Said under the field, where a pattern that does not compile read as "Nothing found" (decision 589).
  handle('search:problem', (query: string, options: SearchOptions) => patternProblem(String(query), options))

  handle('search:replacePlan', (query: string, replacement: string, options?: SearchOptions) =>
    vault.replacePlan(query, replacement, options)
  )

  handle('search:replaceAll', (query: string, replacement: string, options?: SearchOptions) =>
    vault.replaceAll(query, replacement, options)
  )

  handle('search:previewReplace', (query: string, replacement: string, options: SearchOptions, matched: string[]) =>
    vault.previewReplace(query, replacement, options, matched)
  )

  handle('search:replaceOne', (relPath: string, span: MatchSpan, query: string, replacement: string, options: SearchOptions) =>
    vault.replaceOne(relPath, span, query, replacement, options)
  )

  handle('search:replaceInNote', (relPath: string, query: string, replacement: string, options: SearchOptions) =>
    vault.replaceInNote(relPath, query, replacement, options)
  )

  handle('search:undoReplace', (changes: ReplaceChange[]) => vault.undoReplace(changes))

  // ---------------------------------------------------------------- claude

  handle('claude:status', async () => claude.status((await settingsFor(vault.vaultPath)).claudeCommand))

  handle(
    'claude:run',
    async (request: {
      id: string
      mode: ClaudeMode
      prompt: string
      context: string | null
      sessionId?: string | null
    }) => {
      const settings = await settingsFor(vault.vaultPath)
      return await claude.run({
        id: request.id,
        mode: request.mode,
        prompt: request.prompt,
        context: request.context,
        sessionId: request.sessionId ?? null,
        // Read straight from settings on every run rather than trusted from the
        // renderer: what the agent may do is the user's standing decision, and
        // it should not be something a message can widen.
        tools: settings.claudeTools,
        model: settings.claudeModel,
        binaryOverride: settings.claudeCommand,
        // The vault. For the one-shot modes that only means a CLAUDE.md beside
        // the notes is picked up; for the agent it is also the root its file
        // tools are confined to.
        cwd: vault.vaultPath,
        onChunk: (partial) => broadcast('claude:chunk', { id: request.id, text: partial }),
        onActivity: (activity) => broadcast('claude:activity', { id: request.id, activity })
      })
    }
  )

  handle('claude:cancel', (id: string) => claude.cancel(id))

  // ------------------------------------------------------------ code blocks

  /**
   * A note that is a notebook runs its blocks in one session per language, so
   * that the fourth block can use what the second declared. Whether this block
   * can join that session is decided here rather than in the renderer, because
   * it depends on the block's own contents — a Java block with a package in it
   * cannot — and a block that cannot still runs, on its own, with a line in its
   * status saying why.
   */
  handle(
    'code:run',
    async (request: {
      id: string
      lang: string
      code: string
      notePath: string | null
      session: boolean
    }) => {
      const settings = await settingsFor(vault.vaultPath)
      // The note's own folder, so a script can read the file sitting next to
      // it. Falls back to the vault, and then to the home directory in main.
      const cwd =
        vault.vaultPath && request.notePath
          ? path.dirname(toAbsPath(vault.vaultPath, request.notePath))
          : vault.vaultPath
      const timeoutMs = Math.max(1, settings.codeRunTimeout) * 1000
      const onChunk = (stream: 'out' | 'err' | 'in', text: string): void =>
        broadcast('code:chunk', { id: request.id, stream, text })
      const onDisplay = (item: DisplayItem): void => broadcast('code:display', { id: request.id, item })

      const host = settings.codeHost.trim() || null
      let aside: string | null = host ? `Ran on ${host}.` : null
      if (request.session && request.notePath && !host) {
        const plan = sessionPlan(request.lang, request.code, settings.codeRunners)
        if (!('reason' in plan)) {
          return await runInSession({
            id: request.id,
            lang: request.lang,
            code: request.code,
            notePath: request.notePath,
            cwd,
            timeoutMs,
            overrides: settings.codeRunners,
            onChunk,
            onPhase: (phase) => broadcast('code:phase', { id: request.id, phase }),
            onDisplay
          })
        }
        // An empty reason is "there is no runner for this at all", which the
        // one-shot path reports far better than a note in the status line.
        aside = plan.reason || null
        // The block asked for a session and is not getting one, so nothing else
        // will move it off "waiting for the block above".
        broadcast('code:phase', { id: request.id, phase: 'running' })
      }
      // Over SSH the code goes in on standard input, so there is none to type into.
      if (!host) broadcast('code:phase', { id: request.id, phase: 'listening' })

      return await runCode({
        id: request.id,
        lang: request.lang,
        code: request.code,
        cwd,
        timeoutMs,
        overrides: settings.codeRunners,
        note: aside,
        host,
        onChunk,
        onDisplay
      })
    }
  )

  handle('code:cancel', (id: string) => cancelSessionRun(id) || cancelRun(id))
  handle('code:input', (id: string, text: string | null) =>
    sendSessionInput(String(id), typeof text === 'string' ? text : null) || sendRunInput(String(id), typeof text === 'string' ? text : null)
  )

  /** Throws away a note's sessions, so the next block starts from nothing. */
  handle('code:session:restart', (request: { notePath: string; langId: string | null }) =>
    restartSession(request.notePath, request.langId)
  )

  handle('code:sessions', () => listSessions())
  /** A note moved in this window takes its sessions with it, once the window has moved its blocks' output (decision 169). */
  handle('code:sessions:move', (move: Move) => moveSessions(move))

  // ------------------------------------------------------------ language servers

  /** The note as one language's server sees it, or null when servers are off or the language has none. */
  const lspDoc = async (request: LspSync): Promise<LspDoc | null> => {
    const settings = await settingsFor(vault.vaultPath)
    const command = serverCommand(request.langId, settings.languageServerCommands)
    if (!settings.languageServers || !command || !vault.vaultPath) return null
    const { langId, notePath, part, text } = request
    return { vaultPath: vault.vaultPath, langId, command, notePath, part: part ?? null, text }
  }
  /** One of the note's documents (`serverDocs`): `part` names a block of a language with no notebook. */
  type LspSync = { notePath: string; langId: string; part?: number | null; text: string }
  type LspRequest = LspSync & { line: number; character: number }
  const at = (request: LspRequest) => ({ line: request.line, character: request.character })

  handle('lsp:sync', async (request: LspSync) => {
    const doc = await lspDoc(request)
    if (doc) await languageServers.sync(doc)
  })
  handle('lsp:complete', async (request: LspRequest) => {
    const doc = await lspDoc(request)
    return doc ? await languageServers.complete(doc, at(request)) : null
  })
  handle('lsp:hover', async (request: LspRequest) => {
    const doc = await lspDoc(request)
    return doc ? await languageServers.hover(doc, at(request)) : null
  })
  handle('lsp:signature', async (request: LspRequest) => {
    const doc = await lspDoc(request)
    return doc ? await languageServers.signature(doc, at(request)) : null
  })
  handle('lsp:definition', async (request: LspRequest) => {
    const doc = await lspDoc(request)
    return doc ? await languageServers.definition(doc, at(request)) : []
  })
  handle('lsp:references', async (request: LspRequest) => {
    const doc = await lspDoc(request)
    return doc ? await languageServers.references(doc, at(request)) : []
  })
  handle('lsp:rename', async (request: LspRequest & { newName: string }) => {
    const doc = await lspDoc(request)
    return doc ? await languageServers.rename(doc, at(request), request.newName) : { files: [], skipped: 0 }
  })
  handle('lsp:codeActions', async (request: LspRequest) => {
    const doc = await lspDoc(request)
    return doc ? await languageServers.codeActions(doc, { start: at(request), end: at(request) }) : []
  })
  handle('lsp:runAction', async (request: LspRequest & { action: unknown }) => {
    const doc = await lspDoc(request)
    return doc ? await languageServers.runAction(doc, request.action) : { files: [], skipped: 0 }
  })
  handle('lsp:format', async (request: { notePath: string; langId: string; code: string }) => {
    const doc = await lspDoc({ ...request, text: '' })
    return doc ? await languageServers.format(doc, request.code) : null
  })
  /** A rename's or fix's edits to files other than the note in front, which the editor makes itself. */
  handle('lsp:applyElsewhere', async (request: { langId: string; files: LspFileEdit[] }) => {
    const vaultPath = vault.vaultPath
    if (!vaultPath) return { places: 0, files: 0, outsideVault: 0, outsideBlocks: 0, stale: 0 }
    const where = (target: EditTarget): string => path.join(vaultPath, target.kind === 'note' ? target.notePath : target.kind === 'file' ? target.relPath : '')
    return await applyElsewhere(request.files, request.langId, {
      // A note is read as the vault reads it; the text-file reader is for files that are not notes.
      read: async (target) =>
        target.kind === 'note' ? ((await vault.getNote(target.notePath).catch(() => null))?.content ?? null) : readTextFile(where(target), vaultPath, []).catch(() => null),
      write: async (target, text) => {
        if (target.kind === 'note') {
          const saved = await vault.saveNote(target.notePath, text)
          if (!saved.ok) throw new Error(saved.error)
        } else await writeTextFile(where(target), text, vaultPath, [])
      }
    })
  })

  // ------------------------------------------------------------ terminal

  const watchedOwners = new Set<number>()
  handle('terminal:open', (request: { notePath: string | null; cols: number; rows: number }) => {
    const win = currentWindow()
    if (!win || !vault.vaultPath) throw new Error('Open a vault first.')
    const owner = win.webContents.id
    if (!watchedOwners.has(owner)) {
      watchedOwners.add(owner)
      win.webContents.once('destroyed', () => {
        watchedOwners.delete(owner)
        void terminals.closeOwner(owner)
      })
      // A page loaded again, on a vault switch or after a crash, has no tabs for the shells it had (decision 163).
      win.webContents.on('did-start-navigation', (details) => {
        if (details.isMainFrame && !details.isSameDocument) void terminals.closeOwner(owner)
      })
    }
    return terminals.open({ owner, cwd: terminalCwd(vault.vaultPath, request.notePath), cols: request.cols, rows: request.rows })
  })
  handle('terminal:close', (id: string) => terminals.close(id))
  // Keystrokes and sizes go one way, as fast as they are typed; a window reaches only its own shells.
  ipcMain.on('terminal:write', (event, id: string, data: string) => {
    if (terminals.ownerOf(id) === event.sender.id) terminals.write(id, data)
  })
  ipcMain.on('terminal:resize', (event, id: string, cols: number, rows: number) => {
    if (terminals.ownerOf(id) === event.sender.id) terminals.resize(id, cols, rows)
  })

  // ------------------------------------------------------------ debugger

  handle('debug:start', async (request: { id: string; notePath: string; langId: string; code: string; breakpoints: number[] }) => {
    const settings = await settingsFor(vault.vaultPath)
    const command = adapterCommand(request.langId, settings.debugAdapters)
    if (!command) throw new Error(`There is no debugger for ${request.langId} blocks. Set its adapter's command in Settings, under Code.`)
    const host = settings.codeHost.trim()
    if (host) throw new Error(`Blocks run on ${host}, and the debugger runs them only on this computer. Clear the host in Settings, under Code, to debug.`)
    await stopDebugging()
    const cwd = vault.vaultPath ? path.dirname(toAbsPath(vault.vaultPath, request.notePath)) : os.homedir()
    const run = new DebugRun({
      langId: request.langId,
      code: request.code,
      breakpoints: request.breakpoints,
      command,
      cwd,
      onEvent: (event) => {
        if (event.kind === 'ended' && debugging?.run === run) debugging = null
        broadcast('debug:event', { id: request.id, ...event })
      }
    })
    debugging = { id: request.id, run }
  })

  handle('debug:control', async (request: { id: string; action: DebugAction | 'stop' }) => {
    if (debugging?.id !== request.id) return
    if (request.action === 'stop') await stopDebugging()
    else debugging.run.control(request.action)
  })

  handle('code:variables', (request: { notePath: string; langId: string }) => inspectSession(request.notePath, request.langId))

  /** The formatter is a command from the app's own settings, never the vault's, so it needs no consent of its own. */
  handle('code:format', async (request: { lang: string; code: string; notePath: string | null }) => {
    const settings = await settingsFor(vault.vaultPath)
    const cwd = vault.vaultPath && request.notePath ? path.dirname(toAbsPath(vault.vaultPath, request.notePath)) : vault.vaultPath
    return await formatCode({ lang: request.lang, code: request.code, formatters: settings.codeFormatters, cwd })
  })

  // ------------------------------------------------------------ text files

  /** The settings files Stone offers to open, which are the only files outside the vault it will. */
  const settingsFiles = (): string[] => [settingsFile(), ...(vault.vaultPath ? [vaultSettingsFile(vault.vaultPath)] : [])]

  handle('files:list', async () => (vault.vaultPath ? await listVaultFiles(vault.vaultPath) : []))
  handle('files:read', (file: string) => readTextFile(file, vault.vaultPath, settingsFiles()))
  handle('files:write', (file: string, text: string, base?: string) =>
    writeTextFile(file, text, vault.vaultPath, settingsFiles(), base)
  )

  handle('settings:files', async (which: 'app' | 'vault') => {
    if (which === 'app') return settingsFile()
    if (!vault.vaultPath) throw new Error('Open a vault first.')
    const file = vaultSettingsFile(vault.vaultPath)
    // Made on asking, as VS Code makes a workspace's settings file: an empty object to fill in.
    await fs.mkdir(path.dirname(file), { recursive: true })
    await fs.writeFile(file, '{\n}\n', { flag: 'wx' }).catch(() => undefined)
    return file
  })

  /**
   * The object diagram a Java block has, drawn from the objects themselves.
   *
   * This runs the block, so it is behind the same consent the Run button is —
   * asked once, in the renderer, and remembered. The time limit is the one
   * runs already have: a block that will not finish has nothing to draw.
   */
  handle(
    'java:objects',
    async (request: { code: string; prelude?: string[]; notePath: string | null }) => {
      const settings = await settingsFor(vault.vaultPath)
      const cwd =
        vault.vaultPath && request.notePath
          ? path.dirname(toAbsPath(vault.vaultPath, request.notePath))
          : vault.vaultPath
      return await objectDiagram({
        code: request.code,
        prelude: request.prelude ?? [],
        cwd,
        timeoutMs: Math.max(1, settings.codeRunTimeout) * 1000
      })
    }
  )

  // The blocks in a note show which session they belong to and how many blocks
  // have been through it, so the renderer is told whenever that changes.
  watchSessions(() => broadcast('code:sessions', listSessions()))

  // ------------------------------------------------------------ app shell

  handle('app:openExternal', async (url: string) => {
    const refusal = outsideRefusal(url)
    if (refusal) throw new Error(refusal)
    await shell.openExternal(url)
    return true
  })

  /**
   * A new window, open on `vaultPath` — or blank, showing Welcome, when there
   * isn't one yet. Independent of every other open window's vault.
   */
  handle('app:newWindow', async (vaultPath: string | null) => {
    if (!openNewWindow) throw new Error('Not ready yet.')
    await openNewWindow(vaultPath)
    return true
  })

  handle('window:minimize', () => {
    currentWindow()?.minimize()
    return true
  })

  handle('window:toggleMaximize', () => {
    const win = currentWindow()
    if (!win) return false
    if (win.isMaximized()) win.unmaximize()
    else win.maximize()
    return win.isMaximized()
  })

  handle('window:setFullScreen', (on: boolean) => {
    const win = currentWindow()
    // A hidden window driven by stone-ctl going full screen would open a new
    // Space on the screen of whoever is using the machine.
    if (win && !isHeadlessControl()) win.setFullScreen(on)
    return on
  })

  handle('window:close', () => {
    currentWindow()?.close()
    return true
  })

  handle('window:isMaximized', () => currentWindow()?.isMaximized() ?? false)
}
