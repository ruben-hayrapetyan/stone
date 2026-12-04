import { app } from 'electron'
import fs from 'node:fs/promises'
import path from 'node:path'
import type { Settings } from '@shared/types'
import { readSettingsText, type SettingsProblem } from './settings-file'

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  accentHue: 210,
  inboxFolder: 'Notes',
  attachmentsFolder: 'Attachments',
  templateFolder: 'Templates',
  editorFont: 'sans',
  editorFontSize: 16,
  sidebarWidth: 240,
  inspectorWidth: 300,
  editorWidth: 708,
  showStrataRail: false,
  showCanvas: false,
  weekStartsOn: 1,
  vimMode: false,
  keybindings: {},
  spellcheck: true,
  remindersEnabled: true,
  reminderLeadMinutes: 10,
  snapshotsEnabled: true,
  captureShortcut: 'CommandOrControl+Shift+Space',
  trayEnabled: true,
  clipperEnabled: false,
  clipperPort: 41999,
  clipperToken: '',
  clipFolder: 'Clippings',
  cssSnippets: [],
  themeFolder: 'Themes',
  activeTheme: null,
  enabledPlugins: [],
  pdfPageSize: 'A4',
  pdfMargin: 18,
  pdfCoverPage: true,
  pdfToc: true,
  pdfHeaderFooter: true,
  pdfAuthor: '',
  claudeModel: 'sonnet',
  claudeCommand: null,
  claudeMode: 'diagram',
  claudeTools: { write: false, web: false, shell: false },
  codeRunners: {},
  codeFormatters: {},
  codeHost: '',
  languageServers: false,
  languageServerCommands: {},
  debugAdapters: {},
  codeRunTimeout: 30,
  codeRunConfirmed: false,
  gitRepositories: [],
  codeNotebook: true,
  libraryFolders: [],
  favorites: [],
  savedViews: [],
  snippets: [],
  statusBar: true,
  recentVaults: []
}

export function settingsFile(): string {
  return path.join(app.getPath('userData'), 'settings.json')
}

let cache: Settings | null = null

let problem: SettingsProblem | null = null

/** What was wrong with settings.json when it was read, for the window to tell the person. */
export function settingsProblem(): SettingsProblem | null {
  return problem
}

export async function loadSettings(): Promise<Settings> {
  if (cache) return cache
  let raw = ''
  try {
    raw = await fs.readFile(settingsFile(), 'utf8')
  } catch (error) {
    // No file yet is a first launch; any other failure is a file we must not write over.
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      problem = {
        message: `settings.json can't be read (${(error as Error).message}). Stone is using its defaults and won't change the file.`,
        line: null,
        column: null,
        dropped: [],
        writable: false
      }
    }
  }
  const read = readSettingsText(raw, DEFAULT_SETTINGS)
  cache = read.settings
  problem ??= read.problem
  return cache
}

/**
 * The settings already in memory, without awaiting.
 *
 * For the few callers that cannot be async — the protocol handler runs per
 * request and must decide synchronously whether a path is allowed. Returns the
 * defaults before the first load, which denies rather than over-permits.
 */
export function peekSettings(): Settings {
  return cache ?? DEFAULT_SETTINGS
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const current = await loadSettings()
  if (problem && !problem.writable) {
    throw new Error("settings.json has an error Stone can't read around, so it won't overwrite it. Fix or delete the file, then change the setting again.")
  }
  const next = { ...current, ...patch }
  cache = next
  const file = settingsFile()
  await fs.mkdir(path.dirname(file), { recursive: true })
  // Temp-and-rename so a crash mid-write cannot leave unparseable settings.
  const tmp = `${file}.tmp`
  await fs.writeFile(tmp, JSON.stringify(next, null, 2), 'utf8')
  await fs.rename(tmp, file)
  problem = null
  return next
}
