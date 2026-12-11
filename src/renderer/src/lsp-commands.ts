import type { EditorView } from '@codemirror/view'
import type { CommandDef } from './commands'
import { useStone } from './store'
import { activeEditor } from './editor/insert'
import { findReferences, goToDefinition, quickFix, renameSymbol } from './editor/lsp-actions'
import { IconArrowRight, IconBraces, IconSearch, IconSparkle } from './ui/icons'

/**
 * The language server's actions in the palette (PROGRESS.md decision 100).
 * Their keys (F12, Shift-F12, F2, Mod-.) belong to the editor, so these carry
 * none of their own: F2 in the file tree must still rename the file. The
 * palette shows them all the same (decision 173).
 */
function inBlock(action: (view: EditorView) => boolean): () => void {
  return () => {
    const view = activeEditor()
    if (!view || !action(view)) useStone.getState().toast('Put the caret in a code block whose language has a server, with language servers on in Settings.')
  }
}

export const LSP_COMMANDS: CommandDef[] = [
  { id: 'go-to-definition', label: 'Go to definition', group: 'Editor', icon: IconArrowRight, defaultKeys: [], editorKeys: ['F12'], run: inBlock(goToDefinition) },
  { id: 'find-references', label: 'Find references', group: 'Editor', icon: IconSearch, defaultKeys: [], editorKeys: ['Shift+F12'], run: inBlock(findReferences) },
  { id: 'rename-symbol', label: 'Rename symbol', group: 'Editor', icon: IconBraces, defaultKeys: [], editorKeys: ['F2'], run: inBlock(renameSymbol) },
  { id: 'quick-fix', label: 'Quick fix', group: 'Editor', icon: IconSparkle, defaultKeys: [], editorKeys: ['Mod+.'], run: inBlock(quickFix) }
]
