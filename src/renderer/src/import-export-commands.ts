import type { CommandDef } from './commands'
import { exportNoteAs } from './export-note'
import { IMPORT_SOURCES, importNotes } from './import-notes'
import { useStone } from './store'
import { IconDownload, IconUpload } from './ui/icons'

/**
 * Import and the note's Markdown and HTML exports as commands, for the palette and the File menu: importing was only
 * in Settings, and these exports only under the note's More actions (decision 609).
 */
export const IMPORT_EXPORT_COMMANDS: CommandDef[] = [
  ...IMPORT_SOURCES.map(({ kind, id, label, command }): CommandDef => ({
    id,
    label: command,
    group: 'App',
    icon: IconDownload,
    defaultKeys: [],
    run: () => importNotes(kind, label)
  })),
  {
    id: 'export-markdown',
    label: 'Export this note as Markdown',
    group: 'Note',
    icon: IconUpload,
    defaultKeys: [],
    run: () => void exportNoteAs(useStone.getState().activeRelPath, 'markdown')
  },
  {
    id: 'export-html',
    label: 'Export this note as HTML',
    group: 'Note',
    icon: IconUpload,
    defaultKeys: [],
    run: () => void exportNoteAs(useStone.getState().activeRelPath, 'html')
  }
]
