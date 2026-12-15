import { canSplit, insertPane, leaveColumn, setColumnSizes, setRowSizes, settleGrid, splitRefusal, type SplitDirection } from './lib/pane-grid'
import type { LineMatch } from './lib/reveal-range'
import { paintedTheme } from '@shared/themes'
import { closableIds, settlePins } from './lib/tab-pins'
import { create } from 'zustand'
import type {
  Backup,
  Comment,
  GraphData,
  Mention,
  LibraryDoc,
  NoteMeta,
  PluginCommand,
  PropertyDef,
  PropertyType,
  RelationEdge,
  SavedView,
  SearchHit,
  SearchOptions,
  Settings,
  Snapshot,
  Task,
  TaskStatus,
  TrashEntry,
  VaultStats,
  ReplaceCount
} from '@shared/types'
import { listItems, setProperty } from '@shared/frontmatter'
import { folderNotePath } from '@shared/folder-note'
import { contentsText } from '@shared/folder-contents'
import { isShownKind } from '@shared/attachments'
import { isBoardName } from '@shared/board-links'
import { openBoardNamed } from './open-board'
import { openVaultFile } from './open-file'
import { describeError } from './lib/errors'
import { READ_ONLY_NOTE } from './lib/not-utf8-note'
import { folderForNewNote } from './lib/new-note-folder'
import { treeSelection } from './tree-selection'
import { inFolder, movedClosedTabs, movedFavorites, movedUnsaved, movingFiles, retargetOpenNotes } from './lib/retarget'
import { movePath, type Move } from '@shared/path-move'
import { notesMoved } from './lib/doc-moves'
import { createSaveQueue } from './lib/save-queue'
import { afterRead } from './lib/open-doc'
import { reloadOpenNote } from './outside-change'
import { readVault } from './vault-read'
import { restoreVersion } from './restore-version'
import { saveFailed, saveSucceeded } from './save-retry'
import { movesSettled, movesUnderWay, movingOnDisk, noteBackOnDisk, noteRemovedOnDisk } from './deleted-notes'
import { recentNotesMoved } from './recents'
import { canvasSaves } from './canvas-saves'
import { fileChangedOnDisk } from './file-changes'
import { moveElsewhereEnded, moveElsewhereStarted } from './moves-elsewhere'
import { refreshBoards } from './boards'
import { textFileSaves } from './text-file-saves'
import { writeDrafts } from './lib/drafts'
import { openingLine } from './editor/title-line'
import type { LinkOpen } from './lib/link-open'
import { linkPlacement } from './link-placement'
import { conflictMessage } from './lib/conflict-notice'
import { stackToasts, staysUntilDismissed } from './lib/toast-stack'
import { startHistory, step, visit, type Place } from './lib/nav-history'
import { reloadIntoVault, switchingVaults } from './lib/vault-switch'
import { cleanNoteName, namesInFolder, noteNameProblem } from './lib/note-name'
import { closeInPane, closedTabs as closedTabsOf, cycleIndex, rememberClosed, reopenInto, takeReopenable, type ClosedTab } from './lib/tab-moves'

export type View =
  | 'notes'
  | 'search'
  | 'trash'
  | 'views'
  | 'canvas'
  | 'library'
import type { SidePanel } from './lib/side-panels'
import { SEARCH_LISTED } from './lib/search-summary'
export type { SidePanel }

export interface Toast {
  id: number
  message: string
  tone: 'info' | 'success' | 'error'
  /** Identical messages collapse into one row carrying how many arrived. */
  count: number
  /** A button on the toast, such as Undo. */
  action?: ToastAction
}

export interface ToastAction {
  label: string
  run: () => void
}

/**
 * One tab, with its own back/forward stack. History is per tab rather than
 * global because a tab is the thing a person thinks of as "where I was" —
 * a shared stack would make Back in one tab undo navigation in another.
 */
export interface Tab {
  id: string
  relPath: string
  /** Back and Forward's places, each a note and a line; see lib/nav-history. */
  history: Place[]
  index: number
  /**
   * A preview tab, the way an editor's is: opened by a single click, shown in
   * italics, and reused by the next thing opened rather than piling up. One
   * per pane at most. Anything that says "I mean to stay here" — editing it,
   * double-clicking it, dragging it — keeps it.
   */
  preview: boolean
  /** Kept first in the strip and through Close others and Mod+W (`lib/tab-pins.ts`). */
  pinned?: boolean
}

export interface Pane {
  id: string
  tabs: Tab[]
  active: number
  /**
   * How wide this pane is, as a flex weight rather than pixels — a width has
   * to survive the window resizing and a neighbour closing, and a stored pixel
   * count survives neither. Weights are normalised to sum to the pane count,
   * so an untouched pane is exactly 1.
   */
  size: number
  /** The column it is stacked in, and its height there (`lib/pane-grid.ts`). */
  column?: string
  height?: number
}

/**
 * Where an open should land.
 *
 * The default is the editor's own: the pane's preview tab, reused. `newTab`
 * asks for a tab of its own, `keep` for a kept tab rather than a preview one,
 * and `inPlace` navigates the tab already on screen — which is what following
 * a link inside a note does, so that the tab's own Back still leads home.
 */
export interface OpenOpts {
  pane?: number
  newTab?: boolean
  keep?: boolean
  inPlace?: boolean
  /** Line to reveal once the note is open, from a `[[Note#Heading]]` jump. */
  line?: number
  /** The words a search matched on that line, selected once it is revealed (decision 124). */
  match?: LineMatch
}

/** A new note's own: what it holds as it is made, as the frontmatter a view's filters give it. */
export interface NewNoteOpts extends OpenOpts {
  body?: string
}

/**
 * What a drag is carrying while it is in flight.
 *
 * It lives in the store rather than in `dataTransfer` because every pane has
 * to render its drop targets *during* the drag, and dataTransfer's payload is
 * deliberately unreadable until the drop actually happens.
 */
export type PaneDrag =
  | { kind: 'tab'; pane: number; tabId: string; relPath: string }
  | { kind: 'pane'; pane: number }

/** An open buffer. Panes share these, so the same note split twice stays in step. */
export interface Doc {
  content: string
  hash: string | null
  dirty: boolean
  /** Why the last save failed, while it is being retried; see save-retry.ts. */
  saveError?: string | null
  /** Its file was deleted outside Stone; autosave holds off until asked. See deleted-notes.ts. */
  deletedOnDisk?: boolean
  /** Not saved as UTF-8, so read-only until converted; see not-utf8.ts. */
  notUtf8?: boolean
  /** Line the editor should reveal once, from a `[[Note#Heading]]` jump. */
  revealLine: number | null
  /** The search's match on that line, to select along with it. */
  revealMatch?: LineMatch | null
  /**
   * Opened, not shown again in a tab still open, so it starts at its top rather than where it was left: it came back
   * scrolled down however it was opened, which read as the page left where another note had been (decision 611).
   */
  freshOpen?: boolean
}

/**
 * A tab holds either a note or a document, and both have to live in the same
 * history stack — going Back from a PDF should land on the note you came from.
 *
 * Rather than widen `Tab` into a tagged union and rewrite every pane, a
 * document tab's target is its absolute path behind a `doc:` prefix. The tab,
 * its history, and the pane machinery stay plain strings; only the few places
 * that actually render or name a target have to know the difference.
 */
export const DOC_PREFIX = 'doc:'

export function isDocTarget(target: string): boolean {
  return target.startsWith(DOC_PREFIX)
}

export function docPathOf(target: string): string {
  return target.slice(DOC_PREFIX.length)
}

export function docTarget(absPath: string): string {
  return `${DOC_PREFIX}${absPath}`
}

let seq = 0
const nextId = (prefix: string): string => `${prefix}-${++seq}`

/** One question for the text dialog: what to ask, and what to prefill. */
export interface TextRequest {
  title: string
  /** Prefilled and selected, so a rename can be typed straight over. */
  value?: string
  placeholder?: string
  confirmLabel?: string
  /** Why the last answer was refused, shown under the field. */
  error?: string
  /** Answers to suggest as the field is typed in, such as note names. */
  options?: string[]
}

interface StoneState {
  ready: boolean
  settings: Settings | null
  /** What *this window* has open. Every window has its own vault now. */
  vaultPath: string | null
  /**
   * The folder this window is switching to, from the moment it was asked until the page reloads into it. Typing in
   * those seconds was saved into the new vault under the old note's path (decision 614).
   */
  switchingVault: string | null
  stats: VaultStats | null

  view: View
  notes: NoteMeta[]
  tasks: Task[]
  tags: { tag: string; count: number }[]
  folders: string[]
  properties: PropertyDef[]
  /** Resolved frontmatter links, for relation columns and rollups. */
  relations: RelationEdge[]
  templates: NoteMeta[]
  activity: Record<string, number>
  localGraph: GraphData | null

  panes: Pane[]
  activePane: number
  /** The tab or pane currently being dragged, or null when nothing is. */
  paneDrag: PaneDrag | null
  /** Which pane the go-to-file picker will open into, or null when it is shut. */
  quickOpen: number | null
  docs: Record<string, Doc>

  /** The focused pane's note — what the side panels describe. */
  activeRelPath: string | null
  backlinks: NoteMeta[]
  mentions: Mention[]
  comments: Comment[]
  snapshots: Snapshot[]
  /** Permanent copies; these outlive the rolling snapshot window. */
  backups: Backup[]
  sidePanel: SidePanel
  panelOpen: boolean
  /** Which manual topic the Docs panel is reading, or null for its index. */
  docsTopic: string | null
  /**
   * A section of that topic to scroll to, once it is up.
   *
   * State rather than a scroll call because the panel that has to do the
   * scrolling may not be mounted yet: **Explain this block** opens the
   * inspector, switches it to the manual and names a section in one action, and
   * the section only exists in the DOM a render later. The panel clears this
   * when it has used it, so coming back to the same topic does not jump.
   */
  docsSection: string | null
  /**
   * Where the caret is, so the Code panel can say which block you are in.
   *
   * Published by the editor on every selection change rather than read out of
   * it on demand: a panel cannot subscribe to a CodeMirror view it does not
   * own, and polling for a caret is how a panel ends up a frame behind.
   */
  caret: { relPath: string; line: number } | null

  trash: TrashEntry[]

  searchQuery: string
  searchOptions: SearchOptions
  searchHits: SearchHit[]
  /** Whether more notes match than the search lists (decision 651). */
  searchMore: boolean
  searching: boolean

  activeViewId: string | null

  /** Commands contributed by plugins, merged into the palette. */
  pluginCommands: PluginCommand[]

  /** Documents from the watched folders, alongside the notes. */
  documents: LibraryDoc[]
  loadDocuments: () => Promise<void>
  /** Pick a folder to watch. Resolves false when the picker was dismissed. */
  addLibraryFolder: (mode: 'index' | 'copy') => Promise<boolean>
  removeLibraryFolder: (id: string) => Promise<void>
  openDocument: (absPath: string, opts?: OpenOpts) => void

  paletteOpen: boolean
  settingsOpen: boolean
  /** The ask-Claude dialog. Seeded with text when opened from a selection. */
  claudeOpen: boolean
  claudeSeed: string
  sidebarOpen: boolean
  toasts: Toast[]

  boot: () => Promise<void>
  setView: (view: View) => void
  /** True while any dialog is up, so global chords do not fire behind one. */
  modalOpen: () => boolean

  /** Long-running work, shown while it runs. Not the vault's `tasks`. */
  running: { id: string; label: string }[]
  /** Run `work` with a visible indicator; returns whatever `work` returns. */
  withTask: <T>(id: string, label: string, work: () => Promise<T>) => Promise<T>
  toast: (message: string, tone?: Toast['tone'], action?: ToastAction) => void
  dismissToast: (id: number) => void
  dismissAllToasts: () => void
  holdToasts: (held: boolean) => void
  /** Write every note with a pending debounced save, right now. */
  flushSaves: () => Promise<void>

  refreshVault: () => Promise<void>
  loadLocalGraph: () => Promise<void>
  /** How many links out the local graph reaches (decision 653). */
  localGraphDepth: number
  setLocalGraphDepth: (depth: number) => void
  patchNoteMeta: (relPath: string, patch: Partial<NoteMeta>) => void

  openNote: (relPath: string, opts?: OpenOpts) => Promise<void>
  openTarget: (target: string, how?: LinkOpen) => Promise<void>
  closeTab: (paneIndex: number, tabId: string) => void
  /** Close several tabs of one pane, keeping the note being read in front if it stays open. */
  closeTabs: (paneIndex: number, tabIds: string[]) => void
  /** Close every tab in the pane except one — the menu action people expect. */
  closeOtherTabs: (paneIndex: number, tabId: string) => void
  /** Close everything to the right of a tab, for pruning a long session. */
  closeTabsToRight: (paneIndex: number, tabId: string) => void
  focusTab: (paneIndex: number, tabIndex: number) => void
  /** Turn a preview tab into one that stays — the editor's "Keep Open". */
  keepTab: (paneIndex: number, tabId: string) => void
  /** Keep whichever tab is showing this target, wherever it is. */
  keepOpen: (target: string) => void
  focusPane: (paneIndex: number) => void
  /** Opens `relPath` in the new pane, or the note in front when none is given. */
  splitPane: (direction?: SplitDirection, relPath?: string) => void
  closePane: (paneIndex: number) => void
  /** Tabs closed in this window, newest last, for reopening. */
  closedTabs: ClosedTab[]
  /** Close the active tab, or the window when no tab is open. */
  closeActiveTab: () => void
  reopenClosedTab: () => void
  /** Focus the next (1) or previous (-1) tab of the active pane, wrapping. */
  cycleTab: (step: 1 | -1) => void
  setPaneDrag: (drag: PaneDrag | null) => void
  moveTab: (from: { pane: number; tabId: string }, to: { pane: number; index: number }) => void
  tabToNewPane: (from: { pane: number; tabId: string }, at: number) => void
  movePane: (from: number, at: number) => void
  mergePane: (from: number, into: number) => void
  /** The columns' widths, as weights. */
  setPaneSizes: (sizes: number[]) => void
  /** The heights of the panes stacked in one column, as weights. */
  setPaneHeights: (column: number, heights: number[]) => void
  setQuickOpen: (pane: number | null) => void
  goBack: () => void
  goForward: () => void
  canGoBack: () => boolean
  canGoForward: () => boolean

  setDoc: (relPath: string, content: string) => void
  saveDoc: (relPath: string) => Promise<void>
  consumeReveal: (relPath: string) => void
  consumeFreshOpen: (relPath: string) => void

  /** Create a note with this name and open it with the caret in its body; returns its path. */
  createNote: (title: string, folder?: string, opts?: NewNoteOpts) => Promise<string | null>
  /** Ask for a name, then create the note; nothing is written if the name is dismissed. */
  newNote: (folder?: string, opts?: NewNoteOpts) => Promise<string | null>
  createFromTemplate: (title: string, templateRelPath: string, folder?: string) => Promise<void>
  /** Ask for a name, then create a note from the template beside the open one. */
  newNoteFromTemplate: (templateRelPath: string) => Promise<void>
  /** Open the note that defines a folder, writing a starter one if needed. */
  openFolderNote: (folderRel: string, opts?: OpenOpts) => Promise<void>
  /** `quiet` for one of several trashed together: no toast of its own. Both give where it went in the trash. */
  deleteNote: (relPath: string, quiet?: boolean) => Promise<string | null>
  /** Ask, then move a folder and everything in it to the vault trash, with Undo. */
  /** `quiet` also skips the question, which was asked once for all of them. */
  deleteFolder: (relPath: string, quiet?: boolean) => Promise<string | null>
  /** Where the note went, or null when it could not be renamed. */
  renameNote: (relPath: string, title: string) => Promise<string | null>
  moveNote: (relPath: string, folder: string) => Promise<void>
  renameFolder: (relPath: string, name: string) => Promise<void>
  /** Move a folder and all in it into another folder, '' for the vault root. */
  moveFolder: (relPath: string, folder: string) => Promise<void>
  duplicateNote: (relPath: string) => Promise<void>
  toggleFavorite: (relPath: string) => Promise<void>
  /** Sets a property to a plain value, written as the YAML that reads back as that value of its type. */
  setNoteProperty: (relPath: string, key: string, value: string | null, type: PropertyType) => Promise<void>

  toggleTask: (task: Task, status?: TaskStatus) => Promise<void>

  runSearch: (query: string, options?: SearchOptions) => Promise<void>
  setSearchOptions: (patch: Partial<SearchOptions>) => void
  /** What Replace all would rewrite now, counted over every match; null when it can't be counted. */
  replacePlan: (replacement: string) => Promise<ReplaceCount | null>
  replaceAll: (replacement: string) => Promise<void>

  loadTrash: () => Promise<void>
  restoreFromTrash: (relPath: string) => Promise<void>
  emptyTrash: () => Promise<void>

  loadComments: () => Promise<void>
  addComment: (anchor: string, body: string) => Promise<void>
  updateComment: (id: string, patch: { body?: string; resolved?: boolean }) => Promise<void>
  removeComment: (id: string) => Promise<void>
  loadSnapshots: () => Promise<void>
  restoreSnapshot: (id: string) => Promise<void>
  restoreBackup: (id: string) => Promise<void>

  saveView: (view: SavedView) => Promise<void>
  deleteView: (id: string) => Promise<void>
  setActiveView: (id: string | null) => void

  updateSettings: (patch: Partial<Settings>) => Promise<void>
  /** Choose a folder and open it here, replacing whatever this window has open. */
  openFolderHere: () => Promise<void>
  /** Open a folder as the vault in this window. */
  openVault: (vaultPath: string) => Promise<void>
  /** A window of its own, independent of this one — blank, or straight to a folder. */
  openNewWindow: (vaultPath?: string | null) => Promise<void>
  /** Choose a folder and open it in a new window, leaving this one alone. */
  openFolderInNewWindow: () => Promise<void>
  applyCssSnippets: () => Promise<void>
  applyTheme: () => Promise<void>
  /**
   * Ask the user for a single line of text.
   *
   * `window.prompt` throws in Electron — it is overridden to
   * `throw new Error('prompt() is not supported.')` — so every caller of it was
   * dead code that failed silently inside its click handler. This is the
   * replacement: a real dialog, awaited, resolving null when dismissed.
   */
  askText: (request: TextRequest) => Promise<string | null>
  /** The dialog currently open, if any. Rendered by `PromptDialog`. */
  textRequest: (TextRequest & { resolve: (value: string | null) => void }) | null
  resolveText: (value: string | null) => void

  setPalette: (open: boolean) => void
  setSettingsOpen: (open: boolean) => void
  setClaude: (open: boolean, seed?: string) => void
  toggleSidebar: () => void
  setSidePanel: (panel: SidePanel) => void
  togglePanel: () => void
  /** Open the manual, at a topic — and at a section inside it — when named. */
  openDocs: (topic?: string | null, section?: string | null) => void
  /** Called by the panel once it has scrolled to the section it was sent to. */
  clearDocsSection: () => void
  setCaret: (relPath: string, line: number) => void
}

let toastSeq = 0
/** Writes each open note after a pause in typing; see save-queue.ts for why saves of one note never overlap. */
const saves = createSaveQueue((relPath) => writeDoc(relPath), 900)

async function writeDoc(relPath: string): Promise<void> {
  // Not while a move or rename Stone makes is under way, which would write the old path back beside the moved note:
  // the note's buffer follows the move, and its save is made again under the new path (decision 615). Waited on
  // only then: a save that waited a turn every time took in typing it had always left to the next save (decision 619).
  if (movesUnderWay()) await movesSettled()
  // Read at write time, so a save queued behind another writes the newest text.
  const doc = useStone.getState().docs[relPath]
  if (!doc || doc.deletedOnDisk || doc.notUtf8) return
  try {
    const result = await window.stone.notes.save(relPath, doc.content, doc.hash ?? undefined)
    // Text typed while the save was on its way is not on disk yet. Called clean,
    // it was replaced by the disk copy as soon as the watcher saw this write
    // (decision 110); it stays dirty, and its own save is already scheduled.
    useStone.setState((state) => {
      const now = state.docs[relPath]
      if (!now) return state
      return { docs: { ...state.docs, [relPath]: { ...now, dirty: now.content !== doc.content, hash: result.hash } } }
    })
    saveSucceeded(relPath)
  } catch (err) {
    saveFailed(relPath, err)
  }
}

const MAX_TOASTS = 4
const TOAST_MS = 10_000
const toastTimers = new Map<number, ReturnType<typeof setTimeout>>()
let toastsHeld = false

/** Restart a toast's dismissal countdown, unless the pointer is holding the stack or it is an error, which waits to be dismissed. */
function scheduleToastDismiss(id: number, get: () => StoneState): void {
  const existing = toastTimers.get(id)
  if (existing) clearTimeout(existing)
  const toast = get().toasts.find((t) => t.id === id)
  if (toastsHeld || !toast || staysUntilDismissed(toast.tone)) return
  toastTimers.set(
    id,
    setTimeout(() => {
      toastTimers.delete(id)
      get().dismissToast(id)
    }, TOAST_MS)
  )
}

/**
 * Stamp the resolved theme on the document.
 *
 * `system` means "whatever the OS is doing", which the renderer cannot see
 * directly through the settings value — so it asks the media query, and main
 * pushes an update when the OS crosses over while the app is running.
 */
/** The editor's text size, exposed to CSS so the prose measure can follow it. */
export function applyEditorSize(px: number): void {
  document.documentElement.style.setProperty('--editor-size', `${px}px`)
}

/** Settings › Line width, the page's measure at 16px text, which grows with the text size as before (decision 631). */
export function applyEditorWidth(px: number): void {
  document.documentElement.style.setProperty('--measure-ems', String(px / 16))
}

export function applyThemeAttribute(theme: Settings['theme']): void {
  document.documentElement.dataset.theme = paintedTheme(theme, window.matchMedia('(prefers-color-scheme: dark)').matches)
}
function makeTab(relPath: string, preview = false): Tab {
  return { id: nextId('tab'), relPath, ...startHistory(relPath), preview }
}

/**
 * Point a tab at a place, pushing onto its own back stack. `caretLine` is where
 * the caret is in the note it shows, so Back can return there.
 */
function navigate(tab: Tab, to: Place, caretLine: number | null, preview: boolean): Tab {
  const moved = visit(tab, to, caretLine)
  if (moved === tab) return { ...tab, preview: tab.preview && preview }
  return { ...tab, ...moved, relPath: to.relPath, preview }
}

/** The caret's line, from 0, when it is in `relPath`; the store hears of it from the editor. */
function caretLineIn(state: StoneState, relPath: string | undefined): number | null {
  return state.caret && state.caret.relPath === relPath ? state.caret.line - 1 : null
}

/**
 * Put a target in a pane the way an editor does.
 *
 * A single click is a *preview*: it lands in the pane's one preview tab,
 * replacing whatever was in it, so browsing the sidebar leaves one tab behind
 * rather than twenty. Ask for it again and you get the tab you already have.
 * Everything that says you mean to stay — editing, double-clicking, dragging,
 * an explicit new tab — keeps the tab, and the next preview then opens beside
 * it instead of over it.
 *
 * New tabs land immediately right of the active one, so an opened note sits
 * next to the one it was opened from rather than at the far end of a long strip.
 */
function place(panes: Pane[], paneIndex: number, target: string, opts: OpenOpts, caretLine: number | null = null): Pane[] {
  const pane = panes[paneIndex]
  if (!pane) return panes
  const to: Place = { relPath: target, line: opts.line ?? null }

  const preview = !opts.keep && !opts.newTab
  const put = (tabs: Tab[], active: number): Pane[] =>
    panes.map((p, i) => (i === paneIndex ? { ...p, tabs, active } : p))

  if (!opts.newTab) {
    // Already open here: show it, and let a keeping open pin it where it sits.
    // A jump to a line of the note in front is a move Back can undo.
    const open = pane.tabs.findIndex((t) => t.relPath === target)
    if (open !== -1) {
      const tabs = pane.tabs.map((t, i) => {
        if (i !== open) return t
        const kept = preview ? t : { ...t, preview: false }
        return i === pane.active && to.line !== null ? navigate(kept, to, caretLine, kept.preview) : kept
      })
      return put(tabs, open)
    }

    // Following a link is navigation inside the tab you are reading, not an
    // open somewhere else, so it moves that tab and leaves its status alone.
    const reuse = opts.inPlace
      ? pane.active
      : preview
        ? pane.tabs.findIndex((t) => t.preview)
        : -1
    if (reuse !== -1 && pane.tabs[reuse]) {
      const tabs = pane.tabs.map((t, i) =>
        i === reuse ? navigate(t, to, reuse === pane.active ? caretLine : null, opts.inPlace ? t.preview : preview) : t
      )
      return put(tabs, reuse)
    }
  }

  const tabs = [...pane.tabs]
  const at = tabs.length === 0 ? 0 : Math.min(pane.active + 1, tabs.length)
  tabs.splice(at, 0, makeTab(target, preview))
  return put(tabs, at)
}


/**
 * Restore the invariants any pane operation can break: no empty splits, always
 * one pane, a valid active tab in each, and weights that sum to the pane count.
 *
 * Every operation below ends here, which is what lets each of them stay plain
 * arithmetic — none has to reason about what its own edge case did to the rest
 * of the layout.
 */
function settle(
  panes: Pane[],
  preferId?: string,
  fallback = 0
): { panes: Pane[]; activePane: number; activeRelPath: string | null } {
  let next = panes.filter((pane) => pane.tabs.length > 0)
  // Nothing open is still a place: one empty pane, to say so in.
  if (next.length === 0) {
    next = [{ id: panes[0]?.id ?? nextId('pane'), tabs: [], active: 0, size: 1 }]
  }

  next = settleGrid(
    next.map((pane) => {
      const active = Math.max(0, Math.min(pane.active, pane.tabs.length - 1))
      // Folding two splits together can bring two preview tabs into one pane,
      // and a preview tab only means anything while there is one of it: the one
      // being looked at stays provisional, the rest have earned their place.
      const previews = pane.tabs.filter((tab) => tab.preview).length
      const tabs =
        previews > 1
          ? pane.tabs.map((tab, i) => (i === active ? tab : { ...tab, preview: false }))
          : pane.tabs
      // Pinned tabs lead the strip; the tab in front stays in front wherever that puts it.
      const pinned = settlePins(tabs)
      return { ...pane, tabs: pinned, active: pinned.indexOf(tabs[active]) }
    })
  )

  const preferred = preferId ? next.findIndex((pane) => pane.id === preferId) : -1
  const activePane = preferred !== -1 ? preferred : Math.max(0, Math.min(fallback, next.length - 1))
  const pane = next[activePane]
  return { panes: next, activePane, activeRelPath: pane?.tabs[pane.active]?.relPath ?? null }
}

/**
 * Where a note made without a named folder goes: next to whatever is open, not
 * in a separate inbox folder the sidebar gave no sign of. Only an empty vault,
 * with nothing open yet, falls back to the inbox setting.
 */
export function newNoteFolder(): string {
  const { activeRelPath, settings, folders, notes } = useStone.getState()
  const where = { selected: treeSelection(), activeRelPath, inbox: settings?.inboxFolder ?? 'Notes', folders }
  return folderForNewNote({ ...where, notes: notes.map((note) => note.relPath) })
}

/** Ask for a new note's name until it is one the folder can take, or null when dismissed. */
async function askNoteName(folder: string): Promise<string | null> {
  const taken = namesInFolder(useStone.getState().notes.map((note) => note.relPath), folder)
  let request: TextRequest = { title: 'New note', placeholder: 'Name', confirmLabel: 'Create' }
  for (;;) {
    const answer = await useStone.getState().askText(request)
    if (answer === null) return null
    const problem = noteNameProblem(answer, taken)
    if (problem === null) return cleanNoteName(answer)
    request = { ...request, value: answer, error: problem }
  }
}

/** An Undo button for something just moved to the trash, or none when the trash did not say where it went. */
function undoTrash(trashed: string | null): ToastAction | undefined {
  if (!trashed) return undefined
  return { label: 'Undo', run: () => void useStone.getState().restoreFromTrash(trashed) }
}

/**
 * Move a note or folder on disk and keep everything open pointing at it.
 * Pending saves go first: one still waiting would write the old path back.
 */
async function movedOnDisk(move: Omit<Move, 'to'>, act: () => Promise<{ relPath: string }>): Promise<string> {
  await useStone.getState().flushSaves()
  return movingOnDisk(async () => {
    const { relPath: to } = await act()
    await followMove({ ...move, to })
    return to
  })
}

/**
 * Where a note or folder went, by the folder as it is named: on a disk that ignores case, `archive` typed puts it in
 * `Archive`, and the message said "Moved to archive." (decision 590).
 */
function movedMessage(to: string): string {
  return `Moved to ${to.includes('/') ? to.slice(0, to.lastIndexOf('/')) : 'the vault root'}.`
}

/** Point everything open at a note or folder's new path, whoever moved it. */
async function followMove(move: Move): Promise<void> {
  const { vaultPath } = useStone.getState()
  // Code and text files open by their whole paths follow as well (decision 467).
  const moved = movingFiles(movePath(move), vaultPath ? docTarget(`${vaultPath}/`) : null)
  notesMoved(move, Object.keys(useStone.getState().docs))
  const unsaved = movedUnsaved(useStone.getState().docs, moved)
  useStone.setState((state) => ({
    ...retargetOpenNotes(state, moved),
    // A closed tab follows too, so it reopens (decision 461).
    closedTabs: movedClosedTabs(state.closedTabs, moved)
  }))
  for (const relPath of unsaved) saves.schedule(relPath)
  // Favourites follow too, as tabs do (decision 162), and the recent notes (decision 448).
  recentNotesMoved(moved)
  const favorites = movedFavorites(useStone.getState().settings?.favorites ?? [], moved)
  if (favorites) await useStone.getState().updateSettings({ favorites })
}

export const useStone = create<StoneState>((set, get) => ({
  ready: false,
  settings: null,
  vaultPath: null,
  switchingVault: null,
  stats: null,

  view: 'notes',
  notes: [],
  tasks: [],
  tags: [],
  folders: [],
  properties: [],
  relations: [],
  templates: [],
  activity: {},
  localGraph: null,

  panes: [{ id: nextId('pane'), tabs: [], active: 0, size: 1 }],
  activePane: 0,
  closedTabs: [],
  paneDrag: null,
  quickOpen: null,
  docs: {},

  activeRelPath: null,
  backlinks: [],
  mentions: [],
  comments: [],
  snapshots: [],
  backups: [],
  sidePanel: 'backlinks',
  panelOpen: false,
  docsTopic: null,
  docsSection: null,
  caret: null,

  trash: [],

  searchQuery: '',
  searchOptions: { regex: false, caseSensitive: false, wholeWord: false },
  searchHits: [],
  searchMore: false,
  searching: false,

  activeViewId: null,
  pluginCommands: [],
  documents: [],

  paletteOpen: false,
  settingsOpen: false,
  claudeOpen: false,
  claudeSeed: '',
  sidebarOpen: true,
  toasts: [],
  running: [],

  async boot() {
    const settings = await window.stone.settings.get()
    applyThemeAttribute(settings.theme)
    applyEditorSize(settings.editorFontSize)
    applyEditorWidth(settings.editorWidth)
    document.documentElement.dataset.vim = settings.vimMode ? 'on' : 'off'
    set({ settings })
    // A hand-edited settings.json that did not read cleanly is said once, here, rather than silently replaced.
    void window.stone.settings.problem().then((message) => message && get().toast(message, 'error'))
    void window.stone.app.takeCrashNotice().then((message) => message && get().toast(message, 'error'))

    // While the theme is `system`, main tells us when the OS crosses over.
    window.stone.theme.onChange((resolved) => {
      if (useStone.getState().settings?.theme !== 'system') return
      document.documentElement.dataset.theme = resolved
    })

    // What *this* window has open — every window has its own vault now, so
    // this is never read from global settings.
    const { vaultPath } = await window.stone.vault.currentPath()
    set({ vaultPath })

    if (vaultPath) {
      await get().refreshVault()
      void refreshBoards()
      // Theme before snippets, so a snippet can still override the theme.
      void get().applyTheme().then(() => get().applyCssSnippets())
      void window.stone.plugins
        .commands()
        .then((pluginCommands) => set({ pluginCommands }))
        .catch(() => undefined)
    }
    set({ ready: true })

    window.stone.plugins.onCommands((pluginCommands) => set({ pluginCommands }))
    // The first library scan runs in the background in main, so the list
    // arrives after boot rather than during it.
    window.stone.library.onScanned((documents) => set({ documents }))
    void get().loadDocuments()

    // Capture from the global chord, the tray, or a `stone://` link. Main has
    // already raised the window by the time one of these lands.
    window.stone.capture.onAction((action) => {
      switch (action.type) {
        case 'open':
          void get().openNote(action.relPath)
          break
        case 'show':
          break
        case 'new-note':
          void get().createNote(action.title)
          break
      }
    })

    window.stone.vault.onEvent((event) => {
      if (event.type === 'conflict') {
        const { relPath, backupPath } = event
        get().toast(conflictMessage(relPath, backupPath), 'error', {
          label: 'Compare',
          run: () => void import('./compare-commands').then((compare) => compare.compareWithConflictCopy(relPath, backupPath))
        })
      }
      if (event.type === 'reminder') {
        get().toast(`${event.title} — ${event.body}`, 'info')
        return
      }
      if (event.type === 'file-changed') {
        fileChangedOnDisk(event.relPath, event.gone === true)
        return
      }
      if (event.type === 'moving-elsewhere') return moveElsewhereStarted(event.id, followMove)
      if (event.type === 'moved-elsewhere') return moveElsewhereEnded(event.id, event.moved)
      // A note the disk still holds under another spelling was renamed outside Stone, not deleted (decision 450).
      if (event.type === 'note-removed') {
        if (event.to) void followMove({ kind: 'note', from: event.relPath, to: event.to })
        else noteRemovedOnDisk(event.relPath)
      }
      if (event.type === 'note-changed') {
        noteBackOnDisk(event.note.relPath)
        void reloadOpenNote(event.note.relPath)
      }
      // A folder renamed or moved takes its boards with it (decision 577).
      if (event.type === 'folders-changed') void refreshBoards()
      void get().refreshVault()
    })
  },

  setView(view) {
    // A field left by a key to another view is never blurred; what it holds is written first.
    writeDrafts()
    set({ view })
    if (view === 'trash') void get().loadTrash()
  },

  /**
   * Optimistically update one note's indexed metadata. Used for page icons and
   * covers so the sidebar row changes in the same frame as the page, rather
   * than a beat later when the file watcher catches up.
   */
  patchNoteMeta(relPath, patch) {
    set((state) => ({
      notes: state.notes.map((n) => (n.relPath === relPath ? { ...n, ...patch } : n))
    }))
  },

  localGraphDepth: 1,
  setLocalGraphDepth(depth) {
    set({ localGraphDepth: depth })
  },

  async loadLocalGraph() {
    const relPath = get().activeRelPath
    if (!relPath) {
      set({ localGraph: null })
      return
    }
    try {
      set({ localGraph: await window.stone.vault.localGraph(relPath, get().localGraphDepth) })
    } catch {
      set({ localGraph: null })
    }
  },

  /**
   * Show that something is happening while it happens.
   *
   * "Rebuild the vault index" and "Export the whole vault" used to run for many
   * seconds against a large vault with no feedback at all, and then produce a
   * completion toast — so the only way to tell a slow command from a broken one
   * was to wait and find out.
   */
  async withTask(id, label, work) {
    set((state) => ({
      running: state.running.some((t) => t.id === id)
        ? state.running
        : [...state.running, { id, label }]
    }))
    try {
      return await work()
    } finally {
      set((state) => ({ running: state.running.filter((t) => t.id !== id) }))
    }
  },

  modalOpen() {
    const s = get()
    return (
      s.settingsOpen ||
      s.claudeOpen ||
      s.quickOpen !== null ||
      s.textRequest !== null
    )
  },

  toast(message, tone = 'info', action) {
    // A failure that repeats — a watcher on a folder that went away, a sync
    // loop — used to stack an unbounded column of identical rows, each needing
    // its own click, because errors deliberately never expire. Collapsing to a
    // count keeps that decision without the pile.
    // A toast with a button never collapses: each Undo must undo its own delete.
    const existing = action ? undefined : get().toasts.find((t) => t.message === message && t.tone === tone && !t.action)
    if (existing) {
      set((state) => ({
        toasts: state.toasts.map((t) =>
          t.id === existing.id ? { ...t, count: t.count + 1 } : t
        )
      }))
      scheduleToastDismiss(existing.id, get)
      return
    }

    const id = ++toastSeq
    set((state) => ({
      // Four is what fits without the stack becoming the UI.
      toasts: stackToasts(state.toasts, { id, message, tone, count: 1, ...(action ? { action } : {}) }, MAX_TOASTS)
    }))
    scheduleToastDismiss(id, get)
  },

  /** Hold the timer while the pointer is over the stack, so a message being read stays. */
  holdToasts(held) {
    toastsHeld = held
    if (held) {
      for (const timer of toastTimers.values()) clearTimeout(timer)
      toastTimers.clear()
      return
    }
    for (const toast of get().toasts) scheduleToastDismiss(toast.id, get)
  },

  dismissToast(id) {
    const timer = toastTimers.get(id)
    if (timer) {
      clearTimeout(timer)
      toastTimers.delete(id)
    }
    set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }))
    // A stack that empties under the pointer never sees it leave, and stayed held for every toast after.
    if (get().toasts.length === 0) toastsHeld = false
  },

  dismissAllToasts() {
    for (const timer of toastTimers.values()) clearTimeout(timer)
    toastTimers.clear()
    set({ toasts: [] })
    toastsHeld = false
  },

  refreshVault() {
    return readVault()
  },

  // ------------------------------------------------------------- navigation

  async openNote(relPath, opts = {}) {
    const before = get().docs[relPath]
    const note = await window.stone.notes.get(relPath)
    if (!note) {
      get().toast('That note is no longer in the vault.', 'error')
      return
    }
    const hash = await window.stone.notes.hash(relPath)

    set((state) => {
      const paneIndex = Math.min(opts.pane ?? state.activePane, state.panes.length - 1)
      const front = state.panes[paneIndex]
      const caretLine = caretLineIn(state, front?.tabs[front.active]?.relPath)
      const tabOpen = !opts.newTab && Boolean(front?.tabs.some((tab) => tab.relPath === relPath))
      const panes = place(state.panes, paneIndex, relPath, opts, caretLine)
      const now = state.docs[relPath]

      return {
        panes,
        activePane: paneIndex,
        activeRelPath: relPath,
        // Opening a page is a request to read it, so the pane it lands in has
        // to be the one on screen — the sidebar's row-click otherwise opens
        // notes nobody can see.
        view: 'notes',
        docs: {
          ...state.docs,
          [relPath]: {
            ...now,
            // The disk copy put back over typing not yet saved was then saved over it (decisions 128, 129).
            ...afterRead(before, now, { content: note.content, hash }),
            notUtf8: note.notUtf8 === true,
            revealLine: opts.line ?? null,
            revealMatch: opts.match ?? null,
            freshOpen: !tabOpen
          }
        }
      }
    })

    await loadLinks(relPath, set, get)
    if (get().sidePanel === 'comments') void get().loadComments()
    if (get().sidePanel === 'history') void get().loadSnapshots()
    if (get().sidePanel === 'localgraph') void get().loadLocalGraph()
  },

  /**
   * Follow a raw link target, which may carry a `#heading` or `^block` anchor.
   * Resolution happens in main, where aliases and block ids are indexed.
   */
  async openTarget(target, how = 'here') {
    const where = linkPlacement(how)
    try {
      const hit = await window.stone.notes.resolveLink(target)
      if (hit) {
        await get().openNote(hit.relPath, { line: hit.line ?? undefined, ...where })
        return
      }
    } catch {
      // Fall through to the document index, then to creating the note.
    }

    const name = target.split(/[#^]/)[0].trim()
    if (!name) return

    // No note answers to that name — but a document might. This is what makes
    // `[[Calculus III]]` reach a document, so linking a PDF costs no more than
    // linking a note and nobody has to know which kind of thing it is.
    const needle = name.toLowerCase()
    const doc =
      get().documents.find((d) => d.name.toLowerCase() === needle) ??
      get().documents.find((d) => d.name.toLowerCase().startsWith(needle))
    if (doc) {
      get().openDocument(doc.path, where)
      return
    }

    if (isShownKind(name)) {
      const folder = get().settings?.attachmentsFolder ?? 'Attachments'
      await openVaultFile(name, folder, (message) => get().toast(message, 'error'))
      return
    }

    // A link to a canvas opens the board, and never makes a note of its name (decisions 323 and 485).
    if (isBoardName(name)) {
      await openBoardNamed(name, (message) => get().toast(message, 'error'))
      return
    }

    get().toast(`Creating "${name}".`, 'info')
    // A path names the folder too: given whole, its slashes were dropped from the name, so `[[Plans/Fresh]]`
    // made `PlansFresh` wherever new notes go (decision 194).
    const slash = name.lastIndexOf('/')
    if (slash === -1) await get().createNote(name)
    else await get().createNote(name.slice(slash + 1), name.slice(0, slash))
  },

  // ------------------------------------------------------------- documents

  async loadDocuments() {
    try {
      set({ documents: await window.stone.library.list() })
    } catch {
      set({ documents: [] })
    }
  },

  /**
   * Add a watched folder, from wherever the button happens to be.
   *
   * Main picks the folder, saves it and scans it, so all this does is take the
   * new list back — three places offer this button and they were drifting.
   */
  async addLibraryFolder(mode) {
    const settings = get().settings
    try {
      const result = await window.stone.library.addFolder(mode)
      if (!result) return false
      if (settings) set({ settings: { ...settings, libraryFolders: result.libraryFolders } })
      set({ documents: await window.stone.library.list() })
      get().toast(`Watching ${result.folder.label}.`, 'success')
      return true
    } catch (err) {
      get().toast(describeError(err), 'error')
      return false
    }
  },

  async removeLibraryFolder(id) {
    const settings = get().settings
    try {
      const libraryFolders = await window.stone.library.removeFolder(id)
      if (settings) set({ settings: { ...settings, libraryFolders } })
      set({ documents: await window.stone.library.list() })
    } catch (err) {
      get().toast(describeError(err), 'error')
    }
  },

  /**
   * Open a document in a pane, exactly as a note opens.
   *
   * Same tabs, same history, same splits — which is the whole point: a PDF you
   * are reading and the note you are writing about it belong side by side, and
   * that only works if a document is not a different kind of citizen.
   */
  openDocument(absPath, opts = {}) {
    const target = docTarget(absPath)
    set((state) => {
      const paneIndex = Math.min(opts.pane ?? state.activePane, state.panes.length - 1)
      const panes = place(state.panes, paneIndex, target, opts)
      return { panes, activePane: paneIndex, activeRelPath: target, view: 'notes' }
    })
  },

  closeTab(paneIndex, tabId) {
    get().closeTabs(paneIndex, [tabId])
  },

  closeTabs(paneIndex, tabIds) {
    const before = get().activeRelPath
    set((state) => {
      const closing = state.panes[paneIndex]
      if (!closing) return {}
      const closedTabs = rememberClosed(state.closedTabs, closedTabsOf(closing, tabIds))
      const panes = state.panes.map((pane, index) => (index === paneIndex ? closeInPane(pane, tabIds) : pane))
      // An emptied split is closed outright; keeping one on screen is only ever
      // an accident. `settle` also hands the space back to its neighbours.
      return { closedTabs, ...settle(panes, state.panes[state.activePane]?.id, state.activePane) }
    })
    // A different note is now in front, so load it the way switching tabs does.
    const after = get().activeRelPath
    if (after && after !== before) void hydrate(after, set, get)
  },

  closeActiveTab() {
    const state = get()
    const pane = state.panes[state.activePane]
    const tab = pane?.tabs[pane.active]
    // As VS Code: the close key leaves a pinned tab open.
    if (tab?.pinned) state.toast('This tab is pinned. Unpin it to close it with the keyboard.', 'info')
    else if (tab) state.closeTab(state.activePane, tab.id)
    else if (state.panes.every((p) => p.tabs.length === 0)) void window.stone.window.close()
  },

  reopenClosedTab() {
    const known = new Set(get().notes.map((note) => note.relPath))
    const { entry, rest } = takeReopenable(get().closedTabs, (relPath) => known.has(relPath) || isDocTarget(relPath))
    set({ closedTabs: rest })
    if (!entry) return
    const { panes, activePane } = reopenInto(get().panes, get().activePane, entry, () => nextId('tab'))
    set({ panes })
    // Loaded the way switching tabs loads it, so its history comes back untouched.
    get().focusTab(activePane, panes[activePane].active)
  },

  cycleTab(step) {
    const { panes, activePane } = get()
    const pane = panes[activePane]
    if (!pane || pane.tabs.length < 2) return
    get().focusTab(activePane, cycleIndex(pane.tabs.length, pane.active, step))
  },

  closeOtherTabs(paneIndex, tabId) {
    const pane = get().panes[paneIndex]
    if (!pane) return
    get().closeTabs(paneIndex, closableIds(pane.tabs, 'others', tabId))
  },

  closeTabsToRight(paneIndex, tabId) {
    const pane = get().panes[paneIndex]
    if (!pane) return
    get().closeTabs(paneIndex, closableIds(pane.tabs, 'right', tabId))
  },

  focusTab(paneIndex, tabIndex) {
    set((state) => {
      const panes = state.panes.map((pane, index) =>
        index === paneIndex ? { ...pane, active: tabIndex } : pane
      )
      return {
        panes,
        activePane: paneIndex,
        activeRelPath: panes[paneIndex]?.tabs[tabIndex]?.relPath ?? null
      }
    })
    // Reload the buffer and the panels around it, but nothing else: clicking a
    // tab is not navigation, so it must not touch that tab's history. `hydrate`
    // also knows a document tab has no buffer to fetch, where `openNote` would
    // go looking for a note that was never there and report it missing.
    const relPath = get().activeRelPath
    if (relPath) void hydrate(relPath, set, get)
  },

  keepTab(paneIndex, tabId) {
    set((state) => ({
      panes: state.panes.map((pane, index) =>
        index !== paneIndex
          ? pane
          : { ...pane, tabs: pane.tabs.map((t) => (t.id === tabId ? { ...t, preview: false } : t)) }
      )
    }))
  },

  /**
   * Keep every tab showing this target.
   *
   * Buffers are shared between panes, so a note being typed into is being kept
   * everywhere it is on screen — a preview tab that quietly vanished from the
   * split next door while its text was being edited would be a lost edit.
   */
  keepOpen(target) {
    set((state) => {
      if (!state.panes.some((pane) => pane.tabs.some((t) => t.preview && t.relPath === target))) {
        return state
      }
      return {
        panes: state.panes.map((pane) => ({
          ...pane,
          tabs: pane.tabs.map((t) => (t.relPath === target ? { ...t, preview: false } : t))
        }))
      }
    })
  },

  focusPane(paneIndex) {
    set((state) => {
      const pane = state.panes[paneIndex]
      return {
        activePane: paneIndex,
        activeRelPath: pane?.tabs[pane.active]?.relPath ?? state.activeRelPath
      }
    })
  },

  splitPane(direction = 'right', relPath) {
    const refusal = splitRefusal(get().panes, direction)
    if (refusal) return get().toast(refusal)
    set((state) => {
      const current = state.panes[state.activePane]
      const tab = current?.tabs[current.active]
      if (!tab) return state
      const pane: Pane = { id: nextId('pane'), tabs: [makeTab(relPath ?? tab.relPath)], active: 0, size: 1, height: current.height }
      // Beside or below what it came from, not at the far end: a split is a
      // companion to the thing you were already reading.
      return settle(insertPane(state.panes, state.activePane, pane, direction), pane.id)
    })
  },

  closePane(paneIndex) {
    set((state) => {
      if (state.panes.length === 1) return state
      const closing = state.panes[paneIndex]
      const panes = state.panes.filter((_, index) => index !== paneIndex)
      const keep = state.activePane === paneIndex ? undefined : state.panes[state.activePane]?.id
      const closedTabs = rememberClosed(state.closedTabs, closedTabsOf(closing, closing.tabs.map((t) => t.id)))
      return { closedTabs, ...settle(panes, keep, Math.min(state.activePane, panes.length - 1)) }
    })
  },

  setPaneDrag(paneDrag) {
    set({ paneDrag })
  },

  /**
   * Move a tab to a slot in a pane — a reorder when the panes match, a move
   * across the divider when they don't. Either way the `Tab` object itself
   * travels, so its back/forward stack arrives with it.
   */
  moveTab(from, to) {
    set((state) => {
      const source = state.panes[from.pane]
      const position = source?.tabs.findIndex((t) => t.id === from.tabId) ?? -1
      if (!source || position === -1) return state

      // Nobody drags a tab they were done with: a moved tab is a kept tab.
      const tab = { ...source.tabs[position], preview: false }
      // Within one strip, lifting the tab out shifts every later slot down by
      // one — so the slot it was aimed at moves too.
      let index = to.index
      if (to.pane === from.pane && position < index) index -= 1

      const panes = state.panes
        .map((pane, i) =>
          i === from.pane ? { ...pane, tabs: pane.tabs.filter((t) => t.id !== from.tabId) } : pane
        )
        .map((pane, i) => {
          if (i !== to.pane) return pane
          const tabs = [...pane.tabs]
          const at = Math.max(0, Math.min(index, tabs.length))
          tabs.splice(at, 0, tab)
          return { ...pane, tabs, active: at }
        })

      return settle(panes, state.panes[to.pane]?.id, to.pane)
    })
  },

  /** Tear a tab out into a split of its own, at a given column. */
  tabToNewPane(from, at) {
    set((state) => {
      const source = state.panes[from.pane]
      const tab = source?.tabs.find((t) => t.id === from.tabId)
      if (!source || !tab) return state
      // A pane's only tab dropped elsewhere empties the pane it left, so the
      // column count holds and the cap has nothing to say about it.
      if (source.tabs.length > 1 && !canSplit(state.panes, 'right')) return state

      const pane: Pane = {
        id: nextId('pane'),
        tabs: [{ ...tab, preview: false }],
        active: 0,
        size: 1
      }
      const panes = state.panes.map((p, i) =>
        i === from.pane ? { ...p, tabs: p.tabs.filter((t) => t.id !== from.tabId) } : p
      )
      panes.splice(Math.max(0, Math.min(at, panes.length)), 0, pane)
      return settle(panes, pane.id)
    })
  },

  /** Reorder the columns. `at` is a slot between panes, counted before the move. */
  movePane(from, at) {
    set((state) => {
      if (at === from || at === from + 1) return state
      const panes = [...state.panes]
      const [lifted] = panes.splice(from, 1)
      if (!lifted) return state
      // A pane dragged elsewhere leaves the column it was stacked in.
      const pane = leaveColumn(lifted, nextId('column'))
      panes.splice(Math.max(0, Math.min(at > from ? at - 1 : at, panes.length)), 0, pane)
      return settle(panes, pane.id)
    })
  },

  /** Fold one split's tabs into another and close it. */
  mergePane(from, into) {
    set((state) => {
      const source = state.panes[from]
      const target = state.panes[into]
      if (from === into || !source || !target) return state
      // A note already open in the target is the same buffer, not a second copy.
      const incoming = source.tabs.filter(
        (tab) => !target.tabs.some((t) => t.relPath === tab.relPath)
      )
      const panes = state.panes.map((pane, i) => {
        if (i === from) return { ...pane, tabs: [] }
        if (i !== into) return pane
        return {
          ...pane,
          tabs: [...pane.tabs, ...incoming],
          active: incoming.length > 0 ? pane.tabs.length : pane.active
        }
      })
      return settle(panes, target.id, into)
    })
  },

  setPaneSizes(sizes) {
    set((state) => ({ panes: setColumnSizes(state.panes, sizes) }))
  },

  setPaneHeights(column, heights) {
    set((state) => ({ panes: setRowSizes(state.panes, column, heights) }))
  },

  setQuickOpen(pane) {
    set({ quickOpen: pane })
  },

  canGoBack() {
    const state = get()
    const tab = state.panes[state.activePane]?.tabs[state.panes[state.activePane]?.active]
    return Boolean(tab && tab.index > 0)
  },

  canGoForward() {
    const state = get()
    const tab = state.panes[state.activePane]?.tabs[state.panes[state.activePane]?.active]
    return Boolean(tab && tab.index < tab.history.length - 1)
  },

  goBack() {
    stepHistory(-1, set, get)
  },

  goForward() {
    stepHistory(1, set, get)
  },

  // ------------------------------------------------------------- documents

  setDoc(relPath, content) {
    // Written, a note not saved as UTF-8 lost its letters for good (decision 481).
    if (get().docs[relPath]?.notUtf8) return get().toast(READ_ONLY_NOTE, 'info')
    set((state) => {
      const doc = state.docs[relPath]
      if (!doc) return state
      return { docs: { ...state.docs, [relPath]: { ...doc, content, dirty: true } } }
    })

    // Typing into a note is the clearest statement there is that you meant to
    // open it, so it stops being a preview the moment it is edited.
    get().keepOpen(relPath)

    saves.schedule(relPath)
  },

  saveDoc(relPath) {
    return saves.saveNow(relPath)
  },

  /**
   * Write everything that is still sitting in a debounce timer, and wait for
   * saves already on their way, so nothing writes after a move or a quit.
   *
   * `setDoc` waits 900ms before saving, which is right while the app is running
   * and wrong at the moment it stops: a sentence typed and then quit on was
   * simply lost. Called from `beforeunload`, and by main before it lets the
   * quit proceed. A canvas's held write goes too (decision 452), and a text
   * file's (decision 456), after what a field still holds is written into them
   * (third audit, editor 1 and canvas-views 2).
   */
  async flushSaves() {
    writeDrafts()
    await Promise.all([saves.flush(), canvasSaves.flush(), textFileSaves.flush()])
  },

  consumeReveal(relPath) {
    set((state) => {
      const doc = state.docs[relPath]
      if (!doc || doc.revealLine === null) return state
      return { docs: { ...state.docs, [relPath]: { ...doc, revealLine: null, revealMatch: null } } }
    })
  },

  consumeFreshOpen(relPath) {
    set((state) => {
      const doc = state.docs[relPath]
      if (!doc?.freshOpen) return state
      return { docs: { ...state.docs, [relPath]: { ...doc, freshOpen: false } } }
    })
  },

  // ----------------------------------------------------------- note actions

  async createNote(title, folder, { body = '', ...opts } = {}) {
    const target = folder ?? newNoteFolder()
    try {
      // No heading: the filename is the title, so an H1 would just duplicate it. A body given is written as the
      // note is made: written after it was open, a view's frontmatter came in as an outside change, and the caret
      // stayed in front of it (third audit, canvas-views 3).
      const { relPath } = await window.stone.notes.create(target, title, body)
      await get().refreshVault()
      // A note you just made is a note you meant to open, so it never lands in
      // the preview tab that the next click would take back. The caret goes to
      // its body, so the next keystrokes are its first words.
      await get().openNote(relPath, { keep: true, line: openingLine(body, relPath), ...opts })
      set({ view: 'notes' })
      return relPath
    } catch (err) {
      get().toast(describeError(err), 'error')
      return null
    }
  },

  async newNote(folder, opts = {}) {
    const target = folder ?? newNoteFolder()
    const name = await askNoteName(target)
    return name === null ? null : get().createNote(name, target, opts)
  },

  async newNoteFromTemplate(templateRelPath) {
    const target = newNoteFolder()
    const name = await askNoteName(target)
    if (name !== null) await get().createFromTemplate(name, templateRelPath, target)
  },

  async createFromTemplate(title, templateRelPath, folder) {
    try {
      const { relPath } = await window.stone.templates.create(title, templateRelPath, folder)
      await get().refreshVault()
      await get().openNote(relPath, { keep: true, line: 0 })
      set({ view: 'notes' })
    } catch (err) {
      get().toast(describeError(err), 'error')
    }
  },

  async openFolderNote(folderRel, opts = {}) {
    try {
      const existing = folderNotePath(folderRel)
      // Already indexed? Open it without a round trip to the main process, so
      // clicking a folder feels the same as clicking a note.
      if (existing && get().notes.some((n) => n.relPath === existing)) {
        await get().openNote(existing, opts)
        set({ view: 'notes' })
        return
      }
      const { relPath } = await window.stone.folders.note(folderRel)
      await get().refreshVault()
      await get().openNote(relPath, opts)
      set({ view: 'notes' })
    } catch (err) {
      get().toast(describeError(err), 'error')
    }
  },

  async deleteNote(relPath, quiet = false) {
    // Typing not yet saved goes to the trash with the note, as a folder's does, so Undo brings it back (decision 132).
    if (get().docs[relPath]?.dirty) await get().saveDoc(relPath)
    const { trashed } = await window.stone.notes.remove(relPath)
    set((state) => {
      const docs = { ...state.docs }
      delete docs[relPath]
      const panes = state.panes.map((pane) => {
        const tabs = pane.tabs.filter((t) => t.relPath !== relPath)
        return { ...pane, tabs, active: Math.max(0, Math.min(pane.active, tabs.length - 1)) }
      })
      return { docs, ...settle(panes, state.panes[state.activePane]?.id, state.activePane) }
    })
    await get().refreshVault()
    if (!quiet) get().toast('Moved to the vault trash.', 'success', undoTrash(trashed ?? null))
    return trashed ?? null
  },

  async deleteFolder(relPath, quiet = false) {
    // Boards, pictures and PDFs too: a folder of them was "0 notes inside" (third audit, canvas-views 11).
    const holds = quiet ? null : await window.stone.folders.contents(relPath).catch(() => null)
    const confirmed = quiet || await window.stone.dialog.confirm({
      message: `Move “${relPath.split('/').pop()}” and everything in it to the trash?`,
      detail: `${holds ? `${contentsText(holds)} inside. ` : ''}You can restore it from Trash, or with Undo.`,
      confirmLabel: 'Move to Trash'
    })
    if (!confirmed) return null
    try {
      await get().flushSaves()
      const { trashed } = await window.stone.folders.remove(relPath)
      set((state) => {
        // Code and text files open by their whole paths go with it too (decision 476).
        const vaultFiles = state.vaultPath ? docTarget(`${state.vaultPath}/`) : null
        const inside = (path: string): boolean => inFolder(path, relPath, vaultFiles)
        const docs = Object.fromEntries(Object.entries(state.docs).filter(([path]) => !inside(path)))
        const panes = state.panes.map((pane) => {
          const tabs = pane.tabs.filter((tab) => !inside(tab.relPath))
          return { ...pane, tabs, active: Math.max(0, Math.min(pane.active, tabs.length - 1)) }
        })
        return { docs, ...settle(panes, state.panes[state.activePane]?.id, state.activePane) }
      })
      await get().refreshVault()
      if (!quiet) get().toast('Folder moved to the vault trash.', 'success', undoTrash(trashed))
      return trashed
    } catch (err) {
      get().toast(describeError(err), 'error')
      return null
    }
  },

  async renameNote(relPath, title) {
    try {
      // Open tabs follow the file; opening it as well took the reader away from the note in front (decision 114).
      const to = await movedOnDisk({ kind: 'note', from: relPath }, () => window.stone.notes.rename(relPath, title))
      await get().refreshVault()
      return to
    } catch (err) {
      get().toast(describeError(err), 'error')
      return null
    }
  },

  async moveNote(relPath, folder) {
    try {
      const to = await movedOnDisk({ kind: 'note', from: relPath }, () => window.stone.notes.move(relPath, folder))
      await get().refreshVault()
      get().toast(movedMessage(to), 'success')
    } catch (err) {
      get().toast(describeError(err), 'error')
    }
  },

  async renameFolder(relPath, name) {
    try {
      await movedOnDisk({ kind: 'folder', from: relPath }, () => window.stone.folders.rename(relPath, name))
      await get().refreshVault()
    } catch (err) {
      get().toast(describeError(err), 'error')
    }
  },

  async moveFolder(relPath, folder) {
    const name = relPath.slice(relPath.lastIndexOf('/') + 1)
    try {
      const to = await movedOnDisk({ kind: 'folder', from: relPath }, () =>
        window.stone.folders.move(relPath, folder ? `${folder}/${name}` : name)
      )
      await get().refreshVault()
      get().toast(movedMessage(to), 'success')
    } catch (err) {
      get().toast(describeError(err), 'error')
    }
  },

  async duplicateNote(relPath) {
    try {
      // The copy is made from the disk, so typing not yet written goes first (decision 463).
      await get().flushSaves()
      const { relPath: copy } = await window.stone.notes.duplicate(relPath)
      await get().refreshVault()
      if (get().activeRelPath === relPath) await get().openNote(copy)
    } catch (err) {
      get().toast(describeError(err), 'error')
    }
  },

  async toggleFavorite(relPath) {
    const settings = get().settings
    if (!settings) return
    const favorites = settings.favorites.includes(relPath)
      ? settings.favorites.filter((f) => f !== relPath)
      : [...settings.favorites, relPath]
    await get().updateSettings({ favorites })
  },

  /**
   * Write one frontmatter key on a note that may not be open.
   *
   * This is what makes a database view a place you can change things rather
   * than only read them. It goes through the same surgical frontmatter helpers
   * the properties panel uses, so dragging a card between board columns edits
   * exactly one line of YAML and leaves the rest of the file byte-identical.
   *
   * The buffer is patched too when the note happens to be open, since the file
   * watcher would otherwise land an "external change" on a note the user is
   * looking at, and discard nothing but confuse everyone.
   */
  async setNoteProperty(relPath, key, value, type) {
    try {
      const open = get().docs[relPath]
      const content = open?.content ?? (await window.stone.notes.get(relPath))?.content
      if (content === undefined) throw new Error('That note is no longer in the vault.')

      // Quoted where YAML would misread it, as the Properties panel does: written as typed, `Talk: part 2`
      // broke the note's frontmatter (decision 191).
      const next = setProperty(content, key, value, type)
      if (next === content) return

      if (open) {
        // Changed in the open text, as typing does, and written by its own save.
        // Saved first and put back afterwards, it took with it whatever was typed
        // while the save was on its way (decision 129).
        set((state) => ({ docs: { ...state.docs, [relPath]: { ...state.docs[relPath], content: next, dirty: true } } }))
        await saves.saveNow(relPath)
      } else {
        await window.stone.notes.save(relPath, next)
      }
      // Optimistic, so a dragged card lands in its new column on the same frame
      // rather than after the watcher has caught up.
      const shown = value === null ? undefined : type === 'multi' ? listItems(value) : value
      set((state) => ({
        notes: state.notes.map((n) => (n.relPath === relPath ? { ...n, frontmatter: { ...n.frontmatter, [key]: shown } } : n))
      }))
      await get().refreshVault()
    } catch (err) {
      get().toast(describeError(err), 'error')
    }
  },


  // ------------------------------------------------------------------ tasks

  async toggleTask(task, status) {
    const next: TaskStatus = status ?? (task.status === 'done' ? 'todo' : 'done')
    // Optimistic: the checkbox must feel instant even though a file write follows.
    set((state) => ({
      tasks: state.tasks.map((t) => (t.id === task.id ? { ...t, status: next } : t))
    }))
    try {
      // Typing in the note goes first, or its save took the tick for a change made outside Stone (decision 466).
      await get().flushSaves()
      const result = await window.stone.tasks.setStatus(task.relPath, task.line, next, task.raw)
      if (result?.repeated) get().toast('Repeated — the next one is scheduled.', 'success')
    } catch (err) {
      get().toast(describeError(err), 'error')
      await get().refreshVault()
    }
  },

  // ----------------------------------------------------------------- search

  async runSearch(query, options) {
    const merged = { ...get().searchOptions, ...options }
    set({ searchQuery: query, searchOptions: merged, searching: true })
    // A query of spaces searches for them, as in VS Code (decision 496).
    if (!query) {
      set({ searchHits: [], searchMore: false, searching: false })
      return
    }
    try {
      // One more than is listed, to know whether there are more (decision 651).
      const hits = await window.stone.search.query(query, { ...merged, limit: SEARCH_LISTED + 1 })
      // A slower query that resolves after a newer one must not overwrite it.
      if (get().searchQuery === query) {
        set({ searchHits: hits.slice(0, SEARCH_LISTED), searchMore: hits.length > SEARCH_LISTED })
      }
    } catch (err) {
      // A search stopped or refused lists nothing: the rows before it stayed under it, and Replace all with them,
      // which then ran the pattern that had been stopped (third audit, files-search 2).
      if (get().searchQuery === query) set({ searchHits: [], searchMore: false })
      get().toast(describeError(err), 'error')
    } finally {
      set({ searching: false })
    }
  },

  setSearchOptions(patch) {
    const options = { ...get().searchOptions, ...patch }
    set({ searchOptions: options })
    void get().runSearch(get().searchQuery, options)
  },

  async replacePlan(replacement) {
    const { searchQuery, searchOptions } = get()
    if (!searchQuery) return null
    try {
      return await window.stone.search.replacePlan(searchQuery, replacement, searchOptions)
    } catch (err) {
      get().toast(describeError(err), 'error')
      return null
    }
  },

  async replaceAll(replacement) {
    const { searchQuery, searchOptions } = get()
    if (!searchQuery) return
    try {
      await get().flushSaves()
      const result = await window.stone.search.replaceAll(searchQuery, replacement, searchOptions)
      const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`
      const undo = async (): Promise<void> => {
        const { restored, skipped } = await window.stone.search.undoReplace(result.changes)
        get().toast(
          skipped.length === 0
            ? `Put back ${plural(restored, 'note')}.`
            : `Put back ${plural(restored, 'note')}; left ${skipped.join(', ')} alone, edited since.`,
          skipped.length === 0 ? 'success' : 'info'
        )
        await get().refreshVault()
        await get().runSearch(get().searchQuery)
      }
      get().toast(
        `${plural(result.replacements, 'replacement')} across ${plural(result.notes, 'note')}.`,
        'success',
        result.notes > 0 ? { label: 'Undo', run: () => void undo().catch((err) => get().toast(describeError(err), 'error')) } : undefined
      )
      await get().refreshVault()
      await get().runSearch(searchQuery)
    } catch (err) {
      get().toast(describeError(err), 'error')
    }
  },

  // ------------------------------------------------------------------ trash

  async loadTrash() {
    try {
      set({ trash: await window.stone.trash.list() })
    } catch (err) {
      get().toast(describeError(err), 'error')
    }
  },

  async restoreFromTrash(relPath) {
    try {
      const { relPath: restored } = await window.stone.trash.restore(relPath)
      await get().refreshVault()
      await get().loadTrash()
      get().toast(`Restored to ${restored}.`, 'success')
    } catch (err) {
      get().toast(describeError(err), 'error')
    }
  },

  async emptyTrash() {
    try {
      const removed = await window.stone.trash.empty()
      await get().loadTrash()
      // Counted by what was in the trash, folders and boards as well as notes.
      get().toast(`${removed} item${removed === 1 ? '' : 's'} deleted for good.`, 'success')
    } catch (err) {
      get().toast(describeError(err), 'error')
    }
  },

  // --------------------------------------------------------------- comments

  async loadComments() {
    const relPath = get().activeRelPath
    if (!relPath) {
      set({ comments: [] })
      return
    }
    try {
      set({ comments: await window.stone.comments.list(relPath) })
    } catch {
      set({ comments: [] })
    }
  },

  async addComment(anchor, body) {
    const relPath = get().activeRelPath
    if (!relPath || !body.trim()) return
    try {
      await window.stone.comments.add(relPath, anchor, body)
      await get().loadComments()
    } catch (err) {
      get().toast(describeError(err), 'error')
    }
  },

  async updateComment(id, patch) {
    try {
      await window.stone.comments.update(id, patch)
      await get().loadComments()
    } catch (err) {
      get().toast(describeError(err), 'error')
    }
  },

  async removeComment(id) {
    try {
      await window.stone.comments.remove(id)
      await get().loadComments()
    } catch (err) {
      get().toast(describeError(err), 'error')
    }
  },

  // -------------------------------------------------------------- snapshots

  async loadSnapshots() {
    const relPath = get().activeRelPath
    if (!relPath) {
      set({ snapshots: [], backups: [] })
      return
    }
    // Both stores, settled independently: with snapshots switched off the
    // backups are the whole history, and a failure to read one should not
    // blank the other.
    const [snapshots, backups] = await Promise.all([
      window.stone.snapshots.list(relPath).catch(() => []),
      window.stone.backups.list(relPath).catch(() => [])
    ])
    if (get().activeRelPath !== relPath) return
    set({ snapshots, backups })
  },

  async restoreSnapshot(id) {
    const relPath = get().activeRelPath
    if (!relPath) return
    try {
      await restoreVersion(relPath, () => window.stone.snapshots.restore(relPath, id))
      await get().loadSnapshots()
      get().toast('Earlier version restored.', 'success')
    } catch (err) {
      get().toast(describeError(err), 'error')
    }
  },

  async restoreBackup(id) {
    const relPath = get().activeRelPath
    if (!relPath) return
    try {
      await restoreVersion(relPath, () => window.stone.backups.restore(relPath, id))
      await get().loadSnapshots()
      // The Versions panel shows kept versions among the rest, so a restore of one says the same (decision 125).
      get().toast('Earlier version restored.', 'success')
    } catch (err) {
      get().toast(describeError(err), 'error')
    }
  },

  // ----------------------------------------------------------- saved views

  async saveView(view) {
    const settings = get().settings
    if (!settings) return
    const exists = settings.savedViews.some((v) => v.id === view.id)
    const savedViews = exists
      ? settings.savedViews.map((v) => (v.id === view.id ? view : v))
      : [...settings.savedViews, view]
    await get().updateSettings({ savedViews })
    set({ activeViewId: view.id })
  },

  async deleteView(id) {
    const settings = get().settings
    if (!settings) return
    await get().updateSettings({ savedViews: settings.savedViews.filter((v) => v.id !== id) })
    if (get().activeViewId === id) set({ activeViewId: null })
  },

  setActiveView(activeViewId) {
    set({ activeViewId })
  },

  // --------------------------------------------------------------- settings

  async updateSettings(patch) {
    let settings: Settings
    try {
      settings = await window.stone.settings.set(patch)
    } catch (err) {
      get().toast(describeError(err), 'error')
      return
    }
    if (patch.theme) applyThemeAttribute(settings.theme)
    if (patch.editorFontSize !== undefined) applyEditorSize(settings.editorFontSize)
    if (patch.editorWidth !== undefined) applyEditorWidth(settings.editorWidth)
    if (patch.vimMode !== undefined) {
      document.documentElement.dataset.vim = settings.vimMode ? 'on' : 'off'
    }
    set({ settings })
    if (patch.cssSnippets) void get().applyCssSnippets()
    if (patch.activeTheme !== undefined || patch.themeFolder) void get().applyTheme()
  },

  async openFolderHere() {
    // Choosing the folder is part of the switch, so stone-ctl waits through it as well (decision 135).
    await switchingVaults(async () => {
      const picked = await window.stone.vault.choose()
      if (picked) await get().openVault(picked)
    })
  },

  async openVault(vaultPath) {
    await switchingVaults(async () => {
      set({ switchingVault: vaultPath })
      try {
        await window.stone.vault.open(vaultPath)
        reloadIntoVault()
      } catch (err) {
        set({ switchingVault: null })
        get().toast(describeError(err), 'error')
      }
    })
  },

  async openNewWindow(vaultPath) {
    await window.stone.app.newWindow(vaultPath ?? null)
  },

  async openFolderInNewWindow() {
    const picked = await window.stone.vault.choose()
    if (picked) await get().openNewWindow(picked)
  },

  /**
   * The active theme, in its own style element ahead of the snippets one.
   *
   * Order is the whole mechanism here: two stylesheets of equal specificity are
   * resolved by which came last, so putting the theme first is what lets a
   * snippet adjust a theme rather than fight it.
   */
  async applyTheme() {
    let style = document.getElementById('stone-theme') as HTMLStyleElement | null
    if (!style) {
      style = document.createElement('style')
      style.id = 'stone-theme'
      const snippets = document.getElementById('stone-snippets')
      if (snippets) document.head.insertBefore(style, snippets)
      else document.head.appendChild(style)
    }
    try {
      style.textContent = await window.stone.vault.themeCss()
    } catch {
      style.textContent = ''
    }
  },

  /**
   * User CSS lives in the vault and is injected into a single style element, so
   * a snippet can restyle anything the app renders without a build step.
   */
  async applyCssSnippets() {
    let style = document.getElementById('stone-snippets') as HTMLStyleElement | null
    if (!style) {
      style = document.createElement('style')
      style.id = 'stone-snippets'
      document.head.appendChild(style)
    }
    try {
      const snippets = await window.stone.vault.cssSnippets()
      style.textContent = snippets
        .map((s) => `/* ${s.name} */\n${s.css}`)
        .join('\n\n')
    } catch {
      style.textContent = ''
    }
  },

  textRequest: null,

  askText(request) {
    // A second ask while one is open would strand the first promise, so the
    // one already on screen is dismissed rather than replaced silently.
    const open = get().textRequest
    if (open) open.resolve(null)

    return new Promise<string | null>((resolve) => {
      set({ textRequest: { ...request, resolve } })
    })
  },

  resolveText(value) {
    const open = get().textRequest
    if (!open) return
    set({ textRequest: null })
    open.resolve(value)
  },

  setPalette(paletteOpen) {
    set({ paletteOpen })
  },
  setSettingsOpen(settingsOpen) {
    set({ settingsOpen })
  },
  setClaude(claudeOpen, seed) {
    // Pressing the chord again while it is open must not reseed the field and
    // throw away a half-typed prompt.
    if (claudeOpen && get().claudeOpen) return
    set({ claudeOpen, claudeSeed: claudeOpen ? (seed ?? '') : '' })
  },
  toggleSidebar() {
    set((s) => ({ sidebarOpen: !s.sidebarOpen }))
  },
  setSidePanel(sidePanel) {
    set({ sidePanel, panelOpen: true })
    if (sidePanel === 'comments') void get().loadComments()
    if (sidePanel === 'history') void get().loadSnapshots()
    if (sidePanel === 'localgraph') void get().loadLocalGraph()
  },
  togglePanel() {
    set((s) => ({ panelOpen: !s.panelOpen }))
  },
  openDocs(topic = null, section = null) {
    // A named topic always wins, so a command that opens one is not a no-op
    // when the panel is already showing something else.
    set({
      sidePanel: 'docs',
      panelOpen: true,
      ...(topic === null ? {} : { docsTopic: topic }),
      // Cleared even when nothing was named, or the topic would open scrolled
      // to wherever the last question sent it.
      docsSection: section
    })
  },
  clearDocsSection() {
    if (get().docsSection !== null) set({ docsSection: null })
  },
  setCaret(relPath, line) {
    const caret = get().caret
    if (caret && caret.relPath === relPath && caret.line === line) return
    set({ caret: { relPath, line } })
  }
}))

/**
 * Back or Forward in the active tab: to the place before or after, and the
 * line it was left on. A step within the note only moves the caret.
 */
function stepHistory(by: -1 | 1, set: (partial: Partial<StoneState>) => void, get: () => StoneState): void {
  const state = get()
  const pane = state.panes[state.activePane]
  const tab = pane?.tabs[pane.active]
  // A note moved to the trash is passed over, as ⌘⇧T passes over its closed tab; a file other than a note is kept.
  const known = new Set(state.notes.map((note) => note.relPath))
  const there = (relPath: string): boolean => known.has(relPath) || !/\.md$/i.test(relPath)
  const moved = tab && step(tab, by, caretLineIn(state, tab.relPath), there)
  if (!tab || !moved) return
  const { relPath: target, line } = moved.history[moved.index]
  set({
    panes: state.panes.map((p, i) =>
      i !== state.activePane ? p : { ...p, tabs: p.tabs.map((t, j) => (j !== p.active ? t : { ...t, ...moved, relPath: target })) }
    ),
    activeRelPath: target
  })
  const doc = get().docs[target]
  if (target === tab.relPath && doc) {
    if (line !== null) set({ docs: { ...get().docs, [target]: { ...doc, revealLine: line } } })
    return
  }
  void hydrate(target, set, get, line)
}

/** Load a note into the doc map without touching pane history, revealing `line` once it shows. */
async function hydrate(
  relPath: string,
  set: (partial: Partial<StoneState>) => void,
  get: () => StoneState,
  line: number | null = null
): Promise<void> {
  // Navigating back onto a document needs no buffer; the viewer reads the file.
  if (isDocTarget(relPath)) return
  const before = get().docs[relPath]
  const note = await window.stone.notes.get(relPath)
  if (!note) return
  const hash = await window.stone.notes.hash(relPath)
  const state = get()
  const open = state.docs[relPath]
  set({
    docs: {
      ...state.docs,
      // Unsaved text in a buffer another pane has open is newer than the disk.
      [relPath]: {
        ...open,
        ...afterRead(before, open, { content: note.content, hash }),
        notUtf8: note.notUtf8 === true,
        revealLine: line
      }
    }
  })
  await loadLinks(relPath, set, get)
}

/**
 * The Links panel's lists for a note: its linked mentions as soon as they are known, its unlinked ones once found,
 * each only while it is still the note in front. Waiting for both showed the last note's links meanwhile, for most of
 * a second in a large vault, and a slow answer for a note already left could overwrite the next one's (decision 652).
 */
async function loadLinks(
  relPath: string,
  set: (partial: Partial<StoneState>) => void,
  get: () => StoneState
): Promise<void> {
  const mentions = window.stone.notes.mentions(relPath).catch(() => [] as Mention[])
  const backlinks = await window.stone.notes.backlinks(relPath)
  if (get().activeRelPath === relPath) set({ backlinks, mentions: [] })
  const found = await mentions
  if (get().activeRelPath === relPath) set({ mentions: found })
}
