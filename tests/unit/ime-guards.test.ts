/**
 * Every field that acts on Enter or Escape leaves them to an input method that is composing text (PROGRESS.md decision
 * 288), and every file that acts on them says which it is. A Japanese user confirming a word with Enter opened the
 * row quick open had picked, renamed a note to the half-typed name, or sent a half-typed question to Claude; Escape,
 * which drops a candidate, closed the field. The editor's own keys are CodeMirror's, which waits for the input method.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = path.join(__dirname, '../../src/renderer/src')

/** Where text is typed, and Enter or Escape does something there. */
const GUARDED = [
  'components/CanvasFilePicker.tsx',
  'components/CanvasTextCard.tsx',
  'components/canvas-card-keys.ts',
  'components/ClaudeDialog.tsx',
  'components/CommandPalette.tsx',
  'components/DatabaseView.tsx',
  'components/InlineEdit.tsx',
  'components/InlineName.tsx',
  'components/NewBoardButton.tsx',
  'components/NoteView.tsx',
  'components/PageDressing.tsx',
  'components/PromptDialog.tsx',
  'components/QuickOpen.tsx',
  'components/RecentVaults.tsx',
  'components/SettingsModal.tsx',
  'components/SettingsNav.tsx',
  'components/SidePanels.tsx',
  'components/SuggestInput.tsx',
  'components/ThemePicker.tsx',
  'editor/find-bar.ts',
  'editor/run-input.ts',
  'editor/widgets.ts',
  'zen.ts'
]

/** Where no text is typed, or CodeMirror already holds the key back. */
const EXEMPT: Record<string, string> = {
  'components/CanvasView.tsx': 'clears the selection, and leaves a key typed in a field alone (decision 510)',
  'components/CaptureSettings.tsx': 'records a shortcut, keys and all',
  'components/ColumnResizer.tsx': 'a splitter moved by keys',
  'components/KeybindingSettings.tsx': 'records a shortcut, keys and all',
  'components/NotificationsBell.tsx': 'a list of notices, with nothing to type',
  'components/OpenEditors.tsx': 'a list of open notes, with nothing to type',
  'components/TabSwitcher.tsx': 'held open by a modifier, with nothing to type',
  'components/TerminalPanel.tsx': 'a button',
  'components/TrashView.tsx': 'a list of deleted notes, with nothing to type',
  'components/tree-select.ts': 'the tree’s rows',
  'editor/lsp.ts': 'an editor key, which CodeMirror holds back while composing',
  'editor/selection-toolbar.ts': 'an editor key, which CodeMirror holds back while composing',
  'lib/key-sequence.ts': 'names keys; acts on none',
  'lib/tab-release.ts': 'names keys; acts on none',
  'ui/tooltip.ts': 'hides a tooltip, and leaves the key to the field'
}

const ACTS_ON_KEYS = /key [!=]== '(?:Enter|Escape)'/

function sources(dir: string): string[] {
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
    const rel = dir ? `${dir}/${entry.name}` : entry.name
    if (entry.isDirectory()) return sources(rel)
    return /\.tsx?$/.test(entry.name) ? [rel] : []
  })
}

const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8')

describe('Enter and Escape while an input method is composing (decision 288)', () => {
  it('are left to the input method in every field that acts on them', () => {
    expect(GUARDED.filter((rel) => !/\bcomposing\(/.test(read(rel)))).toEqual([])
  })

  it('are thought about in every file that acts on them', () => {
    const acting = sources('').filter((rel) => ACTS_ON_KEYS.test(read(rel)))
    expect(acting.filter((rel) => !GUARDED.includes(rel) && !(rel in EXEMPT))).toEqual([])
    expect([...GUARDED, ...Object.keys(EXEMPT)].filter((rel) => !acting.includes(rel))).toEqual([])
  })
})
