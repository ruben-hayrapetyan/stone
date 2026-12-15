import type { CommandDef } from './commands'
import { docTarget, useStone } from './store'
import { formatBlockAtCaret } from './editor/format-block'
import { startInlineEdit } from './components/InlineEdit'
import { describeError } from './lib/errors'
import { activeEditor } from './editor/insert'
import { focusPaneEditor } from './lib/pane-focus'
import { goToBracketCommand, selectToBracketCommand } from './editor/pair-keys'
import { IconBraces, IconSettings, IconSparkle } from './ui/icons'

/** Open one of the settings files as text, as VS Code's "Open User Settings (JSON)". */
async function openSettingsFile(which: 'app' | 'vault'): Promise<void> {
  try {
    const file = await window.stone.settings.file(which)
    useStone.getState().openDocument(file)
    // The keys go to the file, as to a note opened from Go to file; a frame later, after the palette gives them back
    // to where they were (decision 636).
    requestAnimationFrame(() => focusPaneEditor(useStone.getState().activePane, docTarget(file)))
  } catch (error) {
    useStone.getState().toast(describeError(error), 'error')
  }
}

/** Batch C of the VS Code features: code formatting, Claude in place, settings as text. */
export const CODE_COMMANDS: CommandDef[] = [
  {
    id: 'go-to-bracket',
    label: 'Go to bracket',
    group: 'Editor',
    icon: IconBraces,
    // The editor's own keymap takes the key first; this lists it in the palette.
    defaultKeys: ['Mod+Shift+\\'],
    run: () => {
      const view = activeEditor()
      if (view) goToBracketCommand(view)
    }
  },
  {
    id: 'select-to-bracket',
    label: 'Select to bracket',
    group: 'Editor',
    icon: IconBraces,
    defaultKeys: [],
    run: () => {
      const view = activeEditor()
      if (view) selectToBracketCommand(view)
    }
  },
  {
    id: 'format-code-block',
    label: 'Format the code block',
    group: 'Editor',
    icon: IconBraces,
    defaultKeys: ['Shift+Alt+F'],
    run: () => void formatBlockAtCaret()
  },
  {
    id: 'edit-with-claude',
    label: 'Edit the selection with Claude',
    group: 'Editor',
    icon: IconSparkle,
    defaultKeys: ['Mod+Shift+I'],
    run: startInlineEdit
  },
  {
    id: 'open-settings-file',
    label: 'Open the settings file',
    group: 'App',
    icon: IconSettings,
    defaultKeys: [],
    run: () => void openSettingsFile('app')
  },
  {
    id: 'open-vault-settings-file',
    label: 'Open this vault’s settings file',
    group: 'App',
    icon: IconSettings,
    defaultKeys: [],
    run: () => void openSettingsFile('vault')
  }
]
