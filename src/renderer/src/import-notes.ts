import { importSummary } from '@shared/import-summary'
import { useStone } from './store'

export type ImportKind = 'notion' | 'evernote' | 'appleNotes' | 'markdown'

/** Where notes come from: the name each goes into `Imported/` under, and its command's wording. */
export const IMPORT_SOURCES: { kind: ImportKind; id: string; label: string; command: string }[] = [
  { kind: 'notion', id: 'import-notion', label: 'Notion', command: 'Import notes from Notion' },
  { kind: 'evernote', id: 'import-evernote', label: 'Evernote', command: 'Import notes from Evernote' },
  { kind: 'appleNotes', id: 'import-apple-notes', label: 'Apple Notes', command: 'Import notes from Apple Notes' },
  { kind: 'markdown', id: 'import-markdown', label: 'Markdown', command: 'Import notes from a Markdown folder' }
]

export const IMPORT_TASK = 'import'

/**
 * Import notes from a source into `Imported/<source>`, from Settings, the palette or the File menu (decision 609).
 * One import at a time, shown while it runs: a second click ran a second import alongside, every note written twice,
 * and nothing said the first was running (third audit, import 21).
 */
export function importNotes(kind: ImportKind, label: string): void {
  const store = useStone.getState()
  if (store.running.some((task) => task.id === IMPORT_TASK)) return
  void store
    .withTask(IMPORT_TASK, `Importing ${label} notes…`, () => window.stone.importer.run(kind, `Imported/${label}`))
    .then((result) => {
      if (!result) return
      void useStone.getState().refreshVault()
      const summary = importSummary(result)
      useStone.getState().toast(summary.message, summary.kind)
    })
    .catch((err: Error) => useStone.getState().toast(err.message, 'error'))
}
