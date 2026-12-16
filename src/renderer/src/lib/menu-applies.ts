/**
 * Which of the app menu's commands apply to what is in front, so the menu greys the rest, as macOS and VS Code do
 * and as decision 39 has the context menus offer only what applies (decision 634). Before, no item was ever greyed:
 * with nothing open, Save and Export did nothing and said nothing, and with a board in front Pin this tab and Split
 * the editor acted on the note's tab hidden behind it.
 */

/** What the window shows, as far as the menu's commands care. */
export interface InFront {
  /** The notes view, where the tabs are, is in front rather than the boards, views, library or trash. */
  notesView: boolean
  /** What the tab in front holds: a note, something else such as a PDF or a code file, or nothing. */
  tab: 'note' | 'other' | null
}

/** Commands that act on the note in front, through its editor. */
const ON_THE_NOTE = new Set([
  'save',
  'export-markdown',
  'export-html',
  'export-pdf',
  'insert-file',
  'run-code-block',
  'run-code-above',
  'run-code-all',
  'clear-code-outputs',
  'restart-code-session',
  'format-code-block',
  'edit-with-claude',
  'fold-all',
  'unfold-all',
  'find',
  'replace'
])

/** Panels about the note in front, which bring the notes view forward to show it. */
const ABOUT_THE_NOTE = new Set(['outline', 'properties', 'code-inspector'])

/** Commands that act on the tab in front, whatever it holds. */
const ON_THE_TAB = new Set(['pin-tab', 'split', 'split-down'])

export function appliesInFront(id: string, front: InFront): boolean {
  if (ON_THE_NOTE.has(id)) return front.notesView && front.tab === 'note'
  if (ABOUT_THE_NOTE.has(id)) return front.tab === 'note'
  if (ON_THE_TAB.has(id)) return front.notesView && front.tab !== null
  return true
}
