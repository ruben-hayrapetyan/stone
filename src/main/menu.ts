import { app, BrowserWindow, Menu, shell, type MenuItemConstructorOptions } from 'electron'
import { checkForUpdates } from './updater'

/**
 * The application menu.
 *
 * Stone never called `Menu.setApplicationMenu`, so macOS handed users
 * Electron's default template — whose View menu offers Reload, Force Reload and
 * Toggle Developer Tools. ⌘R in a notes app is a footgun, and the menu that
 * shipped it had no File menu, no Preferences item, and no About Stone.
 *
 * The menu is built from the renderer's own command registry rather than a
 * second hardcoded list, because the registry is already the single source of
 * truth for what an action is called and what it is bound to. That is also what
 * keeps a menu accelerator correct after the user rebinds the command in
 * settings — a hand-maintained menu would go on advertising the old chord.
 */

export interface MenuCommand {
  id: string
  label: string
  /** Already an Electron accelerator; the renderer owns chord formatting. */
  accelerator?: string
  /** False when it does not apply to what is in front, so the menu greys it (decision 634). */
  enabled?: boolean
}

/** Commands under one item, each with its own shorter name there, as File › Import has them (decision 609). */
interface Submenu {
  label: string
  items: [id: string, label: string][]
}

/** Which commands appear where, and where the separators fall. */
const LAYOUT: Record<string, (string | null | Submenu)[]> = {
  File: [
    'open-folder',
    'new-window',
    'open-folder-new-window',
    'open-recent-vault',
    null,
    'new-note',
    null,
    'save',
    'insert-file',
    null,
    {
      label: 'Import',
      items: [
        ['import-notion', 'Notion…'],
        ['import-evernote', 'Evernote…'],
        ['import-apple-notes', 'Apple Notes…'],
        ['import-markdown', 'Markdown folder…']
      ]
    },
    'export-markdown',
    'export-html',
    'export-pdf',
    'export-vault',
    null,
    'close-tab',
    'reopen-closed-tab',
    'pin-tab'
  ],
  Edit: ['find', 'replace'],
  View: [
    'view-notes',
    'view-views',
    'view-canvas',
    'view-library',
    null,
    'back',
    'forward',
    null,
    'toggle-sidebar',
    'toggle-panel',
    'split',
    'split-down',
    'zen-mode',
    'open-editors',
    'next-tab',
    'previous-tab',
    null,
    'outline',
    'properties',
    'code-inspector',
    null,
    'fold-all',
    'unfold-all',
    'toggle-status-bar',
    null,
    'theme'
  ],
  Note: [
    'run-code-block',
    'run-code-above',
    'run-code-all',
    'clear-code-outputs',
    'restart-code-session',
    'format-code-block',
    null,
    'claude',
    'edit-with-claude'
  ],
  Tools: ['palette', 'go-to-file', 'go-to-heading', 'go-to-vault-heading', 'go-to-line', 'search', null, 'reindex', 'vim', null, 'open-settings-file', 'open-vault-settings-file']
}

let current: MenuCommand[] = []

/**
 * macOS keeps the app and its menu bar when the last window closes, and a command chosen then was dropped
 * (decision 166). A window is opened for it, and it runs there once that window can run commands.
 */
let openWindow: () => void = () => {}
let waiting: string | null = null

export function whenNoWindow(open: () => void): void {
  openWindow = open
}

/** The command chosen with no window open, for the window opened for it, once. */
export function takeWaitingCommand(): string | null {
  const id = waiting
  waiting = null
  return id
}

function send(id: string): void {
  const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
  if (win && !win.isDestroyed()) {
    win.webContents.send('menu:invoke', id)
    return
  }
  // A new window is all that New window asks for.
  waiting = id === 'new-window' ? null : id
  openWindow()
}

function itemsFor(section: string, byId: Map<string, MenuCommand>): MenuItemConstructorOptions[] {
  const out: MenuItemConstructorOptions[] = []
  for (const entry of LAYOUT[section] ?? []) {
    if (entry === null) {
      // Never open or double up on a separator, since a command the renderer
      // did not report simply is not there.
      if (out.length > 0 && out[out.length - 1].type !== 'separator') out.push({ type: 'separator' })
      continue
    }
    if (typeof entry !== 'string') {
      const submenu = entry.items.flatMap(([id, label]) => {
        const command = byId.get(id)
        return command ? [{ label, accelerator: command.accelerator, click: () => send(command.id) }] : []
      })
      if (submenu.length > 0) out.push({ label: entry.label, submenu })
      continue
    }
    const command = byId.get(entry)
    if (!command) continue
    out.push({
      label: command.label,
      accelerator: command.accelerator,
      enabled: command.enabled !== false,
      click: () => send(command.id)
    })
  }
  while (out.length > 0 && out[out.length - 1].type === 'separator') out.pop()
  return out
}

export function buildAppMenu(commands: MenuCommand[] = current): void {
  current = commands
  const byId = new Map(commands.map((c) => [c.id, c]))
  const isMac = process.platform === 'darwin'

  // The role's own ⌘W would close the window whenever the page leaves the key alone, as it does while a
  // dialog is open; ⌘W belongs to Close this tab.
  const closeWindow: MenuItemConstructorOptions = { role: 'close', accelerator: 'CommandOrControl+Shift+W' }

  const settings = byId.get('settings')
  const preferences: MenuItemConstructorOptions = {
    label: 'Settings…',
    // ⌘, until the page has said what Settings answers to; after that, its own key or none (decision 167).
    accelerator: settings ? settings.accelerator : 'CommandOrControl+,',
    click: () => send('settings')
  }

  const template: MenuItemConstructorOptions[] = []

  if (isMac) {
    template.push({
      label: app.name,
      submenu: [
        { role: 'about', label: 'About Stone' },
        { type: 'separator' },
        preferences,
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide', label: 'Hide Stone' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit', label: 'Quit Stone' }
      ]
    })
  }

  template.push({
    label: '&File',
    submenu: [
      ...itemsFor('File', byId),
      ...(isMac
        ? [{ type: 'separator' as const }, closeWindow]
        : [
            { type: 'separator' as const },
            preferences,
            { type: 'separator' as const },
            { role: 'quit' as const, label: 'Exit' }
          ])
    ]
  })

  template.push({
    label: '&Edit',
    submenu: [
      { role: 'undo' },
      { role: 'redo' },
      { type: 'separator' },
      { role: 'cut' },
      { role: 'copy' },
      { role: 'paste' },
      { role: 'pasteAndMatchStyle' },
      { role: 'delete' },
      { role: 'selectAll' },
      // Find and Replace in the note, as VS Code's Edit menu has them (decision 638).
      { type: 'separator' },
      ...itemsFor('Edit', byId),
      ...(isMac
        ? ([
            { type: 'separator' },
            { label: 'Speech', submenu: [{ role: 'startSpeaking' }, { role: 'stopSpeaking' }] }
          ] as MenuItemConstructorOptions[])
        : [])
    ]
  })

  template.push({
    label: '&View',
    submenu: [
      ...itemsFor('View', byId),
      { type: 'separator' },
      // Zoom is the accommodation people reach for most, and there was no way
      // to reach it: no menu, and no accelerators registered anywhere.
      { role: 'resetZoom', label: 'Actual Size' },
      { role: 'zoomIn' },
      { role: 'zoomOut' },
      { type: 'separator' },
      { role: 'togglefullscreen' }
    ]
  })

  template.push({ label: '&Note', submenu: itemsFor('Note', byId) })
  template.push({ label: '&Tools', submenu: itemsFor('Tools', byId) })

  template.push({
    label: '&Window',
    // On the menu itself, the role is what makes macOS list the open windows under it; as an item inside, it
    // was a dead "Window" entry and no list (decision 170).
    ...(isMac ? { role: 'window' as const } : {}),
    submenu: isMac
      ? [{ role: 'minimize' }, { role: 'zoom' }, { type: 'separator' }, { role: 'front' }]
      : [{ role: 'minimize' }, { role: 'zoom' }, { type: 'separator' }, closeWindow]
  })

  template.push({
    role: 'help',
    submenu: [
      {
        // The manual is a panel rather than a page, so this opens the inspector
        // on it — which is also where Help is looked for first.
        label: 'Stone Manual',
        click: () => send('docs')
      },
      { type: 'separator' },
      {
        label: 'Check for Updates…',
        click: () => checkForUpdates(true)
      },
      { type: 'separator' },
      {
        label: 'Stone on GitHub',
        click: () => void shell.openExternal('https://github.com/DevoidSloth/Stone')
      },
      { type: 'separator' },
      {
        // Not in the View menu, where Electron's default put it and where ⌘R
        // sat next to it. Developer tools belong behind a deliberate reach.
        label: 'Toggle Developer Tools',
        accelerator: isMac ? 'Alt+Command+I' : 'Ctrl+Shift+I',
        click: () => BrowserWindow.getFocusedWindow()?.webContents.toggleDevTools()
      }
    ]
  })

  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}
