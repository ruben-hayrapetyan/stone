/**
 * The command registry.
 *
 * Every action a keystroke or the palette can trigger is declared once, here,
 * with an id, a default chord, and a body that reads the store directly rather
 * than closing over React state. That last part is what makes the list usable
 * from three places at once — the palette renders it, the window keydown
 * handler dispatches against it, and settings lists it for rebinding — without
 * any of them having to re-derive what a command *is*.
 *
 * Ids are stable strings because they are the key a user's rebinding is stored
 * under. Renaming one silently drops that binding, so don't.
 */

import type { ReactElement } from 'react'
import { nextTheme, themeLabel } from '@shared/themes'
import type { Settings } from '@shared/types'
import { isDocTarget, useStone } from './store'
import { exportNoteToPdf } from './export-note'
import { describeError } from './lib/errors'
import { askForAnimation } from './editor/animate'
import { activeEditor } from './editor/insert'
import { makeLink } from './editor/format'
import { blockDocsAt } from './editor/block-complete'
import { insertPickedFiles } from './editor/slash'
import { noteSessions, notePathFacet, restartSession, runFenceAtCursor, runFences } from './editor/run-code'
import { clearOutputs } from './editor/clear-outputs'
import { boundKeys, chordOnPlatform } from '@shared/chords'
import { IS_MAC, normaliseChord } from './lib/keys'
import { bindingsOf, type Bindings } from './lib/key-sequence'
import { focusPaneEditor } from './lib/pane-focus'
import { keysToFront } from './region-focus'
import { revealInTree } from './tree-reveal'
import { startTabSwitch } from './components/TabSwitcher'
import { indexForNumber, tabForNumber } from './lib/tab-moves'
import { requestTree } from './lib/tree-requests'
import { goToLine } from './quick-open-request'
import { EDITOR_COMMANDS } from './editor-commands'
import { TABLE_COMMANDS } from './table-commands'
import { IMPORT_EXPORT_COMMANDS } from './import-export-commands'
import { APP_COMMANDS } from './app-commands'
import { CODE_COMMANDS } from './code-commands'
import { LSP_COMMANDS } from './lsp-commands'
import { NOTIFICATION_COMMANDS } from './notification-commands'
import { TERMINAL_COMMANDS } from './terminal-commands'
import { PANEL_COMMANDS } from './panel-commands'
import { TAG_COMMANDS } from './tag-commands'
import { THEME_COMMANDS } from './theme-commands'
import { DEBUG_COMMANDS } from './debug-commands'
import { PROBLEM_COMMANDS } from './problem-commands'
import { COMPARE_COMMANDS } from './compare-commands'
import { GIT_COMMANDS } from './git-commands'
import { saveAgain } from './deleted-notes'
import { convertToUtf8 } from './not-utf8'
import { writeDrafts } from './lib/drafts'
import { renameInDialog } from './rename-in-dialog'
import { boardsOpenedFrom } from './open-board'
import { viewBackTo } from './lib/view-back'
import {
  IconBoard,
  IconBook,
  IconBraces,
  IconDownload,
  IconPrint,
  IconFolder,
  IconImage,
  IconLayers,
  IconNote,
  IconOutline,
  IconPlay,
  IconPlus,
  IconProperties,
  IconRefresh,
  IconSearch,
  IconSettings,
  IconSparkle,
  IconSplit,
  IconSun,
  IconTable,
  IconTrash,
  IconX,
  IconChevronLeft,
  IconChevronRight,
  IconRestore,
  IconLink,
  IconArrowRight
} from './ui/icons'

type IconComponent = (props: { size?: number }) => ReactElement

export type CommandGroup = 'Navigation' | 'Create' | 'Note' | 'Editor' | 'App'

export interface CommandContext {
  /** What the user has typed into the palette, for commands that consume it. */
  query: string
}

export interface CommandDef {
  id: string
  /** A function when the wording depends on state, e.g. a toggle's direction. */
  label: string | ((ctx: CommandContext) => string)
  group: CommandGroup
  icon: IconComponent
  /** Chords bound out of the box. Users override the whole list, not one entry. */
  defaultKeys: string[]
  /** Keys the editor answers for this command and the app does not, shown in the palette (decision 173). */
  editorKeys?: string[]
  /** Hidden from the palette — bindings only, for things it makes no sense to click. */
  paletteHidden?: boolean
  /** Acts on whatever is typed, so it matches any query and is listed after real matches. */
  usesQuery?: boolean
  /**
   * A promise is waited for by stone-ctl, so a reload or window the work caused is reported as the command's
   * own (decision 133). One that waits on the user, as a prompt in the page does, must not be returned.
   */
  run: (ctx: CommandContext) => void | Promise<unknown>
}

const s = (): ReturnType<typeof useStone.getState> => useStone.getState()

/** The note in front, for the commands that act on a note; a PDF or book in front is not one. */
const noteInFront = (): string | null => {
  const relPath = s().activeRelPath
  return relPath && !isDocTarget(relPath) ? relPath : null
}


function focusSplit(number: number): void {
  const pane = indexForNumber(s().panes.length, number)
  if (pane === null) return
  s().focusPane(pane)
  focusPaneEditor(pane, s().activeRelPath)
}

function goToTab(number: number): void {
  const { panes, activePane } = s()
  const tab = tabForNumber(panes[activePane]?.tabs.length ?? 0, number)
  if (tab === null) return
  s().focusTab(activePane, tab)
  focusPaneEditor(activePane, s().activeRelPath)
}

export const COMMANDS: CommandDef[] = [
  // ------------------------------------------------------------- navigation

  {
    id: 'palette',
    label: 'Search notes, or run a command',
    group: 'Navigation',
    icon: IconSearch,
    // ⌘⇧P as well, the palette's key in VS Code and the one hands reach for.
    // ⌘K also starts VS Code's pairs, such as ⌘K ⌘S, through the palette it opens (decision 127).
    defaultKeys: ['Mod+K', 'Mod+Shift+P'],
    paletteHidden: true,
    // A second ⌘K closes it — the same key that opens a thing is the
    // instinctive one to reach for when backing out of it.
    run: () => s().setPalette(!s().paletteOpen)
  },
  {
    id: 'go-to-file',
    label: 'Go to a file',
    group: 'Navigation',
    icon: IconNote,
    defaultKeys: ['Mod+P'],
    run: () => s().setQuickOpen(s().activePane)
  },
  {
    id: 'search',
    label: 'Search the whole vault',
    group: 'Navigation',
    icon: IconSearch,
    defaultKeys: ['Mod+Shift+F'],
    run: () => s().setView('search')
  },
  {
    id: 'view-notes',
    label: 'Go to notes',
    group: 'Navigation',
    icon: IconNote,
    defaultKeys: ['Mod+1'],
    run: () => s().setView('notes')
  },
  {
    id: 'view-views',
    label: 'Go to views',
    group: 'Navigation',
    icon: IconTable,
    defaultKeys: ['Mod+2'],
    run: () => s().setView('views')
  },
  {
    id: 'view-canvas',
    label: 'Go to canvas',
    group: 'Navigation',
    icon: IconBoard,
    defaultKeys: ['Mod+3'],
    run: () => s().setView('canvas')
  },
  {
    id: 'view-library',
    // Documents open in panes like notes; this is the gallery for browsing them
    // and for managing which folders are watched.
    label: 'Browse all documents',
    group: 'Navigation',
    icon: IconFolder,
    defaultKeys: ['Mod+4'],
    run: () => s().setView('library')
  },
  {
    id: 'library-add-folder',
    label: 'Add a PDF folder to the library…',
    group: 'Navigation',
    icon: IconFolder,
    defaultKeys: [],
    run: () => s().addLibraryFolder('index')
  },
  {
    id: 'view-trash',
    label: 'Open the trash',
    group: 'Navigation',
    icon: IconTrash,
    defaultKeys: [],
    run: () => s().setView('trash')
  },
  {
    id: 'back',
    label: 'Back',
    group: 'Navigation',
    icon: IconLayers,
    // Not ⌥← as well: the global handler preventDefaults whatever it matches,
    // even mid-edit, and ⌥← is how macOS moves the caret a word left. Binding
    // it here took a system-wide text gesture away everywhere in the app.
    // In a note Mod+[ outdents, so VS Code's own Back key works there too.
    defaultKeys: ['Mod+[', IS_MAC ? 'Ctrl+-' : 'Alt+ArrowLeft'],
    run: () => {
      const view = viewBackTo(s().view, boardsOpenedFrom())
      if (view) s().setView(view)
      else s().goBack()
    }
  },
  {
    id: 'forward',
    label: 'Forward',
    group: 'Navigation',
    icon: IconLayers,
    // See Back: ⌥→ belongs to the text cursor.
    defaultKeys: ['Mod+]', IS_MAC ? 'Ctrl+Shift+-' : 'Alt+ArrowRight'],
    run: () => s().goForward()
  },

  // ----------------------------------------------------------------- create

  {
    id: 'new-note',
    label: (ctx) => (ctx.query.trim() ? `Create note "${ctx.query.trim()}"` : 'Create a note'),
    group: 'Create',
    icon: IconPlus,
    usesQuery: true,
    defaultKeys: ['Mod+N'],
    // A typed query is already the name; otherwise ask for one before writing anything.
    run: (ctx) => void (ctx.query.trim() ? s().createNote(ctx.query.trim()) : s().newNote())
  },
  {
    id: 'claude',
    label: (ctx) =>
      ctx.query.trim() ? `Ask Claude to draw "${ctx.query.trim()}"` : 'Ask Claude for a diagram',
    group: 'Create',
    icon: IconSparkle,
    usesQuery: true,
    // ⌘⇧A, next to nothing else: the editor owns ⌘⇧K, M and H, and this has to
    // work from inside a note, which is the only place its answer can land.
    defaultKeys: ['Mod+Shift+A'],
    run: (ctx) => s().setClaude(true, ctx.query.trim())
  },
  {
    id: 'claude-animation',
    label: (ctx) =>
      ctx.query.trim()
        ? `Animate "${ctx.query.trim()}" with Claude`
        : 'Animate an algorithm with Claude',
    group: 'Create',
    icon: IconPlay,
    usesQuery: true,
    // No chord of its own. It is a slow, deliberate thing to ask for — once a
    // page, not once a paragraph — and the palette is where it belongs.
    defaultKeys: [],
    run: (ctx) => void askForAnimation(ctx.query.trim())
  },
  {
    id: 'run-code-block',
    label: 'Run the code block at the cursor',
    group: 'Editor',
    icon: IconPlay,
    // ⇧⌘⏎, next to the ⌘⏎ that makes a task. Bound here rather than in the
    // editor's own keymap: CodeMirror does not stop the event reaching the
    // window handler, so a chord in both places would run the block and then
    // immediately stop it.
    defaultKeys: ['Mod+Shift+Enter'],
    run: () => {
      const view = activeEditor()
      if (!view) return
      if (!runFenceAtCursor(view)) {
        s().toast('Put the cursor in a code block Stone knows how to run.', 'info')
      }
    }
  },
  {
    id: 'make-link',
    label: 'Make link',
    group: 'Editor',
    icon: IconLink,
    // No key: Mod+Shift+K, which it had, deletes the line as in VS Code.
    defaultKeys: [],
    run: () => {
      const view = activeEditor()
      if (view) makeLink(view)
    }
  },
  {
    id: 'go-to-line',
    label: 'Go to line',
    group: 'Editor',
    icon: IconArrowRight,
    defaultKeys: [IS_MAC ? 'Ctrl+G' : 'Mod+G'],
    run: () => void goToLine()
  },
  {
    id: 'run-code-above',
    label: 'Run every code block down to the cursor',
    group: 'Editor',
    icon: IconPlay,
    defaultKeys: [],
    run: () => {
      const view = activeEditor()
      if (!view) return
      const ran = runFences(view, 'above')
      if (ran === 0) s().toast('No code blocks above the cursor.', 'info')
    }
  },
  {
    id: 'run-code-all',
    label: 'Run every code block in the note',
    group: 'Editor',
    icon: IconPlay,
    defaultKeys: [],
    run: () => {
      const view = activeEditor()
      if (!view) return
      const ran = runFences(view, 'all')
      if (ran === 0) s().toast('This note has no code blocks Stone can run.', 'info')
    }
  },
  {
    id: 'clear-code-outputs',
    label: 'Clear the output of every code block in the note',
    group: 'Editor',
    icon: IconPlay,
    defaultKeys: [],
    run: () => {
      const view = activeEditor()
      if (!view) return
      if (clearOutputs(view) === 0) s().toast('No code block in this note has output to clear.', 'info')
    }
  },
  {
    id: 'restart-code-session',
    label: 'Restart the note’s code session',
    group: 'Editor',
    icon: IconPlay,
    defaultKeys: [],
    run: () => {
      const view = activeEditor()
      if (!view) return
      const notePath = view.state.facet(notePathFacet)
      const live = noteSessions(notePath)
      if (live.length === 0) {
        s().toast('This note has no code session running.', 'info')
        return
      }
      restartSession(notePath, null)
      s().toast(
        `Restarted the ${live.map((session) => session.label).join(' and ')} session${live.length > 1 ? 's' : ''}. The next block starts from nothing.`,
        'info'
      )
    }
  },
  {
    id: 'insert-file',
    label: 'Embed an image or a PDF',
    group: 'Editor',
    icon: IconImage,
    defaultKeys: [],
    run: () => {
      const view = activeEditor()
      if (!view) {
        s().toast('Open a note first — an embed has to go somewhere.', 'info')
        return
      }
      void insertPickedFiles(view)
    }
  },
  // ------------------------------------------------------------------- note

  {
    id: 'save',
    label: 'Save this note',
    group: 'Note',
    icon: IconNote,
    defaultKeys: ['Mod+S'],
    // A note deleted outside Stone is written back only when asked, and ⌘S asks. A table cell's typing goes in first.
    run: () => {
      writeDrafts()
      const relPath = s().activeRelPath
      if (relPath) void (s().docs[relPath]?.deletedOnDisk ? saveAgain(relPath) : s().saveDoc(relPath))
    }
  },
  {
    id: 'convert-to-utf8',
    label: 'Convert this note to UTF-8',
    group: 'Note',
    icon: IconNote,
    defaultKeys: [],
    // A note saved in an older encoding is read-only until converted (decision 481).
    run: () => {
      const relPath = s().activeRelPath
      if (!relPath) return
      if (s().docs[relPath]?.notUtf8) void convertToUtf8(relPath)
      else s().toast('This note is already saved as UTF-8.', 'info')
    }
  },
  {
    id: 'close-tab',
    label: 'Close this tab',
    group: 'Note',
    icon: IconX,
    // As in every tabbed editor: ⌘W closes the tab, and the window only once no tab is left.
    defaultKeys: ['Mod+W'],
    run: () => {
      s().closeActiveTab()
      keysToFront()
    }
  },
  {
    id: 'reopen-closed-tab',
    label: 'Reopen closed tab',
    group: 'Note',
    icon: IconRestore,
    defaultKeys: ['Mod+Shift+T'],
    run: () => {
      s().reopenClosedTab()
      keysToFront()
    }
  },
  {
    id: 'reveal-in-tree',
    label: 'Reveal this note in the file tree',
    group: 'Note',
    icon: IconFolder,
    defaultKeys: [],
    run: () => {
      const relPath = noteInFront()
      if (relPath) revealInTree({ kind: 'reveal', relPath })
    }
  },
  {
    id: 'collapse-all',
    label: 'Collapse all folders in the file tree',
    group: 'Note',
    icon: IconFolder,
    defaultKeys: [],
    run: () => void requestTree({ kind: 'collapse-all' })
  },
  {
    id: 'rename-note',
    label: 'Rename this note',
    group: 'Note',
    icon: IconNote,
    defaultKeys: [],
    run: () => {
      const relPath = noteInFront()
      // In its row of the tree when the tree is there to show it, else in a dialog.
      if (!relPath || requestTree({ kind: 'rename', relPath })) return
      void renameInDialog(relPath)
    }
  },
  {
    id: 'duplicate-note',
    label: 'Duplicate this note',
    group: 'Note',
    icon: IconNote,
    defaultKeys: [],
    run: () => {
      const relPath = noteInFront()
      if (relPath) void s().duplicateNote(relPath)
    }
  },
  {
    id: 'trash-note',
    label: 'Move this note to the trash',
    group: 'Note',
    icon: IconTrash,
    defaultKeys: [],
    run: () => {
      const relPath = noteInFront()
      if (relPath) void s().deleteNote(relPath)
    }
  },
  {
    id: 'next-tab',
    label: 'Next tab',
    group: 'Navigation',
    icon: IconChevronRight,
    defaultKeys: ['Mod+Alt+ArrowRight'],
    run: () => {
      s().cycleTab(1)
      keysToFront()
    }
  },
  {
    id: 'previous-tab',
    label: 'Previous tab',
    group: 'Navigation',
    icon: IconChevronLeft,
    defaultKeys: ['Mod+Alt+ArrowLeft'],
    run: () => {
      s().cycleTab(-1)
      keysToFront()
    }
  },
  {
    id: 'recent-tab',
    label: 'Switch to a recently used tab',
    group: 'Navigation',
    icon: IconRestore,
    // Ctrl arrives as Mod outside macOS, so a Ctrl+Tab binding there could never be pressed.
    defaultKeys: [IS_MAC ? 'Ctrl+Tab' : 'Mod+Tab'],
    run: () => startTabSwitch(1)
  },
  {
    id: 'recent-tab-back',
    label: 'Switch to the least recently used tab',
    group: 'Navigation',
    icon: IconRestore,
    defaultKeys: [IS_MAC ? 'Ctrl+Shift+Tab' : 'Mod+Shift+Tab'],
    run: () => startTabSwitch(-1)
  },
  // As VS Code: a split by number, and a tab of the focused split by number,
  // each taking the keyboard with it. Mod+1…4 already switch views.
  ...[1, 2, 3].map(
    (number): CommandDef => ({
      id: `focus-split-${number}`,
      label: `Focus split ${number}`,
      group: 'Navigation',
      icon: IconSplit,
      defaultKeys: [`Mod+Alt+${number}`],
      paletteHidden: true,
      run: () => focusSplit(number)
    })
  ),
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(
    (number): CommandDef => ({
      id: `go-to-tab-${number}`,
      label: number === 9 ? 'Go to the last tab' : `Go to tab ${number}`,
      group: 'Navigation',
      icon: IconChevronRight,
      // Ctrl arrives as Mod outside macOS, where VS Code uses Alt instead.
      defaultKeys: [IS_MAC ? `Ctrl+${number}` : `Alt+${number}`],
      paletteHidden: true,
      run: () => goToTab(number)
    })
  ),
  {
    id: 'close-window',
    label: 'Close window',
    group: 'App',
    icon: IconX,
    defaultKeys: ['Mod+Shift+W'],
    run: () => void window.stone.window.close()
  },
  {
    id: 'outline',
    label: 'Show the outline',
    group: 'Note',
    icon: IconOutline,
    defaultKeys: [],
    run: () => {
      s().setView('notes')
      s().setSidePanel('outline')
    }
  },
  {
    id: 'properties',
    label: 'Edit note properties',
    group: 'Note',
    icon: IconProperties,
    defaultKeys: [],
    run: () => {
      s().setView('notes')
      s().setSidePanel('properties')
    }
  },
  {
    id: 'code-inspector',
    label: 'Inspect the code in this note',
    group: 'Note',
    icon: IconBraces,
    defaultKeys: [],
    run: () => {
      s().setView('notes')
      s().setSidePanel('code')
    }
  },
  {
    // The manual lives in the inspector, which only the notes view has a column
    // for — so asking for it from elsewhere goes to the note you were on,
    // which is also where an example would have been inserted.
    id: 'docs',
    label: 'Open the manual',
    group: 'Note',
    icon: IconBook,
    defaultKeys: [],
    run: () => {
      s().setView('notes')
      s().openDocs()
    }
  },
  {
    // The manual is only ever wanted about the thing under the caret, and
    // finding that page is the part that costs: `hash` is four screens into a
    // long topic about figures. This opens it at the section, so the answer is
    // on the screen rather than somewhere on the page that is.
    id: 'docs-block',
    label: 'Explain the block at the caret',
    group: 'Note',
    icon: IconBook,
    defaultKeys: [],
    run: () => {
      const view = activeEditor()
      s().setView('notes')
      if (!view) {
        s().openDocs()
        return
      }
      const found = blockDocsAt(view.state, view.state.selection.main.head)
      s().openDocs(found.topic, found.section)
    }
  },
  {
    id: 'export-pdf',
    label: 'Export this note as a PDF',
    group: 'Note',
    icon: IconPrint,
    // Its old ⌘⇧P belongs to the palette now; it stays one search away there.
    defaultKeys: [],
    run: () => {
      const relPath = s().activeRelPath
      if (!relPath) {
        s().toast('Open a note first — there is nothing to export.', 'info')
        return
      }
      void s().withTask('export-pdf', 'Exporting the note as a PDF…', () =>
        exportNoteToPdf(relPath)
      )
    }
  },
  {
    id: 'export-vault',
    label: 'Export the whole vault',
    group: 'Note',
    icon: IconDownload,
    defaultKeys: [],
    run: () => {
      void s()
        // The notes are copied from the disk, so typing not yet written goes first (decision 463).
        .withTask('export-vault', 'Exporting the vault…', async () => {
          await s().flushSaves()
          return window.stone.exporter.vault()
        })
        .then((result) => {
          if (!result) return
          const notes = `${result.count} note${result.count === 1 ? '' : 's'}`
          const others = result.files ? ` and ${result.files} other file${result.files === 1 ? '' : 's'}` : ''
          // A file that could not be copied is named, as the export may be kept as a backup (decision 477).
          const left = result.failed.length
          const named = `${result.failed.slice(0, 3).join(', ')}${left > 3 ? `, and ${left - 3} more` : ''}`
          const files = left === 1 ? 'One file' : `${left} files`
          const leftOut = left === 0 ? '' : ` ${files} could not be copied: ${named}.`
          s().toast(`${notes}${others} exported to ${result.folder}.${leftOut}`, left === 0 ? 'success' : 'error')
        })
        .catch((err) => s().toast(describeError(err), 'error'))
    }
  },

  // ----------------------------------------------------------------- editor

  {
    id: 'split',
    label: 'Split the editor',
    group: 'Editor',
    icon: IconSplit,
    defaultKeys: ['Mod+Shift+E'],
    run: () => {
      s().splitPane()
      keysToFront()
    }
  },
  {
    id: 'toggle-panel',
    label: 'Toggle the side panel',
    group: 'Editor',
    icon: IconOutline,
    // VS Code's secondary side bar key. ⌘⇧O is Go to a heading, as VS Code's go to symbol.
    defaultKeys: ['Mod+Alt+B'],
    run: () => s().togglePanel()
  },
  {
    id: 'toggle-sidebar',
    label: 'Toggle the sidebar',
    group: 'Editor',
    icon: IconLayers,
    defaultKeys: ['Mod+Shift+B'],
    run: () => s().toggleSidebar()
  },
  {
    id: 'word-wrap',
    label: () => (s().settings?.wordWrap === false ? 'Wrap long lines' : 'Stop wrapping long lines'),
    group: 'Editor',
    icon: IconSettings,
    // VS Code's key. On a Mac it is ⌥Z, which would otherwise type Ω; letters are read by their key, so it reaches here.
    defaultKeys: ['Alt+Z'],
    run: () => s().updateSettings({ wordWrap: s().settings?.wordWrap === false })
  },
  {
    id: 'vim',
    label: () => (s().settings?.vimMode ? 'Turn off vim mode' : 'Turn on vim mode'),
    group: 'Editor',
    icon: IconSettings,
    defaultKeys: [],
    run: () => s().updateSettings({ vimMode: !s().settings?.vimMode })
  },

  // -------------------------------------------------------------------- app

  {
    id: 'theme',
    // Cycles rather than toggles. A two-way switch destroyed `system` on the
    // first click, and there was no way back to it outside Settings.
    label: () => {
      const next = nextTheme(s().settings?.theme ?? 'system')
      return next === 'system' ? 'Match the system theme' : `Use the ${themeLabel(next)} theme`
    },
    group: 'App',
    icon: IconSun,
    defaultKeys: [],
    run: () => s().updateSettings({ theme: nextTheme(s().settings?.theme ?? 'system') })
  },
  {
    id: 'reindex',
    label: 'Rebuild the vault index',
    group: 'App',
    icon: IconRefresh,
    defaultKeys: [],
    run: () => {
      void s()
        .withTask('reindex', 'Rebuilding the vault index…', async () => {
          await window.stone.vault.reindex()
          await s().refreshVault()
        })
        .then(() => s().toast('Vault reindexed.', 'success'))
        .catch((err) => s().toast(describeError(err), 'error'))
    }
  },
  {
    id: 'settings',
    label: 'Open settings',
    group: 'App',
    icon: IconSettings,
    // ⌘, is a convention strong enough that its absence reads as a missing
    // feature, and nothing else was bound to it.
    defaultKeys: ['Mod+,'],
    run: () => s().setSettingsOpen(true)
  },
  {
    id: 'open-folder',
    label: 'Open folder…',
    group: 'App',
    icon: IconFolder,
    // The VS Code convention: ⌘O opens a folder into the window you're
    // already looking at, rather than starting a new one.
    defaultKeys: ['Mod+O'],
    run: () => s().openFolderHere()
  },
  {
    id: 'new-window',
    label: 'New window',
    group: 'App',
    icon: IconFolder,
    defaultKeys: ['Mod+Shift+N'],
    run: () => s().openNewWindow(null)
  },
  {
    id: 'open-folder-new-window',
    label: 'Open folder in new window…',
    group: 'App',
    icon: IconFolder,
    defaultKeys: [],
    run: () => s().openFolderInNewWindow()
  },
  ...EDITOR_COMMANDS,
  ...TABLE_COMMANDS,
  ...IMPORT_EXPORT_COMMANDS,
  ...APP_COMMANDS,
  ...CODE_COMMANDS,
  ...DEBUG_COMMANDS,
  ...PROBLEM_COMMANDS,
  ...COMPARE_COMMANDS,
  ...GIT_COMMANDS,
  ...LSP_COMMANDS,
  ...NOTIFICATION_COMMANDS,
  ...TERMINAL_COMMANDS,
  ...THEME_COMMANDS,
  ...TAG_COMMANDS,
  ...PANEL_COMMANDS
]

export const COMMANDS_BY_ID = new Map(COMMANDS.map((c) => [c.id, c]))

export function commandLabel(command: CommandDef, ctx: CommandContext): string {
  return typeof command.label === 'function' ? command.label(ctx) : command.label
}

/** The chords currently bound to a command, honouring the user's override. */
export function keysFor(command: CommandDef, overrides: Settings['keybindings']): string[] {
  const custom = boundKeys(overrides[command.id])
  return (custom ?? command.defaultKeys).map((chord) => normaliseChord(chordOnPlatform(chord, IS_MAC))).filter(Boolean)
}

/**
 * Flatten the registry into the lookup the keydown handler needs.
 *
 * Later commands win a collision, which only matters when a user has bound one
 * chord twice; the settings screen warns about that rather than silently
 * resolving it, so this is the fallback rather than the mechanism.
 */
export function buildKeymap(overrides: Settings['keybindings']): Bindings<CommandDef> {
  return bindingsOf(COMMANDS.flatMap((command) => keysFor(command, overrides).map((binding) => [binding, command] as const)))
}
