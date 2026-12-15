import { describeError } from './lib/errors'
import { useStone } from './store'
import { outputsShown } from './editor/export-outputs'

/**
 * Exporting a note to PDF, from wherever it was asked for.
 *
 * The title bar, the command palette, the sidebar's context menu and the note's
 * own `…` menu all reach this, so all four behave identically — including the
 * two things the palette command used to get wrong: an error from main became
 * an unhandled rejection with no toast, and the finished file was never
 * revealed.
 *
 * The save comes first on purpose. `export:pdf` reads the note from disk, so
 * without a flush the PDF quietly misses whatever was typed in the last second
 * before the button was pressed.
 */

/** One at a time. The print window is a shared, single-document surface. */
let running = false

export async function exportNoteToPdf(relPath: string | null): Promise<void> {
  const store = useStone.getState()

  if (!relPath) {
    store.toast('Open a note first.', 'error')
    return
  }
  if (running) return
  running = true

  try {
    await store.saveDoc(relPath)
    const saved = await window.stone.exporter.pdf(relPath, outputsShown(relPath))
    // No path means the save dialog was dismissed, which is not an error.
    if (!saved) return
    useStone.getState().toast(`Exported to ${saved}.`, 'success')
    void window.stone.exporter.reveal(saved)
  } catch (err) {
    useStone.getState().toast((err as Error).message, 'error')
  } finally {
    running = false
  }
}

/**
 * Export a note as Markdown or HTML, from its menu, the palette or the File menu (decision 609). The export reads
 * the note as saved, so what was typed in the moment before is saved first, as for a PDF (decision 475).
 */
export async function exportNoteAs(relPath: string | null, kind: 'markdown' | 'html'): Promise<void> {
  const { saveDoc, toast } = useStone.getState()
  if (!relPath) {
    toast('Open a note first.', 'error')
    return
  }
  try {
    await saveDoc(relPath)
    const saved =
      kind === 'html'
        ? await window.stone.exporter.html(relPath, outputsShown(relPath))
        : await window.stone.exporter.markdown(relPath)
    if (!saved) return
    toast(`Exported to ${saved}.`, 'success')
    void window.stone.exporter.reveal(saved)
  } catch (err) {
    toast(describeError(err), 'error')
  }
}
