import { copyLineDown, deleteLine, moveLineDown, moveLineUp, toggleComment } from '@codemirror/commands'
import type { EditorView } from '@codemirror/view'
import type { CommandDef } from './commands'
import { useStone } from './store'
import { activeEditor } from './editor/insert'
import { changeSelectionCase, joinSelectedLines, sortSelectedLines } from './editor/line-commands'
import { foldAll, unfoldAll } from './editor/live-preview'
import { openQuickOpen } from './quick-open-request'
import { selectNextOccurrence } from '@codemirror/search'
import { toggleFoldAtCursor, toggleTaskAtCursor } from './editor/caret-toggles'
import { openFind, openReplace } from './editor/find-bar'
import { insertMath, setBlockKind, wrapSelection } from './editor/format'
import { ownKeysOf } from './editor/user-keys'
import { selectLinesAtEachCursor } from './editor/vscode-keys'
import {
  IconArrowLeft,
  IconArrowRight,
  IconBraces,
  IconCheck,
  IconCollapseAll,
  IconComment,
  IconCopy,
  IconHash,
  IconList,
  IconNote,
  IconOutline,
  IconSearch,
  IconSort,
  IconTrash
} from './ui/icons'

/**
 * VS Code's editor commands, findable in the palette. Most already had keys in
 * the editor; a key bound here too reaches the editor when focus is elsewhere,
 * and the window leaves alone a key the editor has already handled.
 */
function inEditor(run: (view: EditorView) => boolean): () => void {
  return () => {
    const view = activeEditor()
    if (!view) return
    run(view)
    view.focus()
  }
}

const quickOpenWith = (query: string) => (): void => openQuickOpen(useStone.getState().activePane, query)

/**
 * A key the editor answers itself, Find's ⌘F or Bold's ⌘B, as a command: Settings › Keyboard lists it, finds it by
 * name or key, warns when another command has it, and can give it away (decision 638).
 */
type EditorAction = (view: EditorView) => boolean

const ownKey = (id: string, label: string, icon: CommandDef['icon'], run: EditorAction): CommandDef => ({
  id,
  label,
  group: 'Editor',
  icon,
  defaultKeys: [],
  editorKeys: ownKeysOf(id),
  run: inEditor(run)
})

const EDITOR_OWN_KEY_COMMANDS: CommandDef[] = [
  ownKey('find', 'Find in this note', IconSearch, openFind),
  ownKey('replace', 'Replace in this note', IconSearch, openReplace),
  ownKey('bold', 'Bold', IconNote, (v) => wrapSelection(v, '**')),
  ownKey('italic', 'Italic', IconNote, (v) => wrapSelection(v, '*')),
  ownKey('underline', 'Underline', IconNote, (v) => wrapSelection(v, '<u>')),
  ownKey('highlight', 'Highlight', IconNote, (v) => wrapSelection(v, '==')),
  ownKey('inline-code', 'Inline code', IconBraces, (v) => wrapSelection(v, '`')),
  ownKey('insert-math', 'Insert math', IconBraces, insertMath),
  ownKey('toggle-task', 'Make a task, or move it on', IconCheck, toggleTaskAtCursor),
  ownKey('fold-section', 'Fold or unfold this section', IconCollapseAll, toggleFoldAtCursor),
  ownKey('bullet-list', 'Bulleted list', IconList, (v) => setBlockKind(v, 'bullet')),
  ownKey('select-line', 'Select the line', IconList, selectLinesAtEachCursor),
  ownKey('add-next-match', 'Add the next match', IconSearch, selectNextOccurrence)
]

export const EDITOR_COMMANDS: CommandDef[] = [
  {
    id: 'go-to-heading',
    label: 'Go to a heading in this note',
    group: 'Navigation',
    icon: IconOutline,
    defaultKeys: ['Mod+Shift+O'],
    run: quickOpenWith('@')
  },
  {
    id: 'go-to-vault-heading',
    label: 'Go to a heading in any note',
    group: 'Navigation',
    icon: IconHash,
    defaultKeys: ['Mod+T'],
    run: quickOpenWith('#')
  },
  { id: 'toggle-comment', label: 'Toggle comment', group: 'Editor', icon: IconComment, defaultKeys: ['Mod+/'], run: inEditor(toggleComment) },
  { id: 'move-line-up', label: 'Move line up', group: 'Editor', icon: IconArrowLeft, defaultKeys: ['Alt+ArrowUp'], run: inEditor(moveLineUp) },
  { id: 'move-line-down', label: 'Move line down', group: 'Editor', icon: IconArrowRight, defaultKeys: ['Alt+ArrowDown'], run: inEditor(moveLineDown) },
  { id: 'duplicate-line', label: 'Duplicate line', group: 'Editor', icon: IconCopy, defaultKeys: ['Shift+Alt+ArrowDown'], run: inEditor(copyLineDown) },
  { id: 'delete-line', label: 'Delete line', group: 'Editor', icon: IconTrash, defaultKeys: ['Mod+Shift+K'], run: inEditor(deleteLine) },
  { id: 'sort-lines', label: 'Sort lines', group: 'Editor', icon: IconSort, defaultKeys: [], run: inEditor(sortSelectedLines) },
  { id: 'join-lines', label: 'Join lines', group: 'Editor', icon: IconList, defaultKeys: [], run: inEditor(joinSelectedLines) },
  { id: 'upper-case', label: 'Transform to upper case', group: 'Editor', icon: IconSort, defaultKeys: [], run: inEditor((v) => changeSelectionCase(v, 'upper')) },
  { id: 'lower-case', label: 'Transform to lower case', group: 'Editor', icon: IconSort, defaultKeys: [], run: inEditor((v) => changeSelectionCase(v, 'lower')) },
  { id: 'title-case', label: 'Transform to title case', group: 'Editor', icon: IconSort, defaultKeys: [], run: inEditor((v) => changeSelectionCase(v, 'title')) },
  { id: 'fold-all', label: 'Fold everything', group: 'Editor', icon: IconCollapseAll, defaultKeys: [], run: inEditor(foldAll) },
  { id: 'unfold-all', label: 'Unfold everything', group: 'Editor', icon: IconCollapseAll, defaultKeys: [], run: inEditor(unfoldAll) },
  {
    id: 'toggle-status-bar',
    label: () => (useStone.getState().settings?.statusBar ? 'Hide the status bar' : 'Show the status bar'),
    group: 'App',
    icon: IconList,
    defaultKeys: [],
    run: () => void useStone.getState().updateSettings({ statusBar: !useStone.getState().settings?.statusBar })
  },
  ...EDITOR_OWN_KEY_COMMANDS
]
