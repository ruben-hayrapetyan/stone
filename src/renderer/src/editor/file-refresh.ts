import { StateEffect } from '@codemirror/state'
import { ViewPlugin, type EditorView } from '@codemirror/view'
import { isShownKind } from '@shared/attachments'
import { onFileChanged } from '../file-changes'

/** A file a note shows changed on disk, so its pictures and documents are drawn anew (decision 460). */
export const filesChanged = StateEffect.define<null>()

/**
 * Draws a note's embeds anew when a picture, film, sound or PDF changes, once a frame however many change, as a sync
 * brings them; a code file or a canvas saved as it is typed in leaves the note alone.
 */
export const fileRefresh = ViewPlugin.fromClass(
  class {
    frame = 0
    readonly off: () => void

    constructor(view: EditorView) {
      this.off = onFileChanged((relPath) => {
        if (this.frame || !isShownKind(relPath)) return
        this.frame = requestAnimationFrame(() => {
          this.frame = 0
          view.dispatch({ effects: filesChanged.of(null) })
        })
      })
    }

    destroy(): void {
      this.off()
      cancelAnimationFrame(this.frame)
    }
  }
)
