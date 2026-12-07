import { ViewPlugin, type EditorView } from '@codemirror/view'
import { holdReveal, revealHold } from './live-lines'

/**
 * Holds what a note shows as markdown from the moment the mouse goes down
 * until the click, or double- or triple-click, is over (decision 123). The
 * clicked line's markup then appears, and the words around it move after the
 * person has finished pointing at them rather than between two clicks.
 */

/** How long after letting go a further click still counts as part of the same one; macOS's default is about this. */
const MULTI_CLICK_MS = 500

export const holdRevealWhileClicking = ViewPlugin.fromClass(
  class {
    timer: ReturnType<typeof setTimeout> | undefined
    destroyed = false

    constructor(readonly view: EditorView) {}

    hold(): void {
      clearTimeout(this.timer)
      if (!this.view.state.field(revealHold, false)) this.view.dispatch({ effects: holdReveal.of(true) })
      // The button can come up anywhere, outside the editor too.
      window.addEventListener('mouseup', () => this.releaseSoon(), { once: true, capture: true })
    }

    releaseSoon(): void {
      clearTimeout(this.timer)
      if (this.destroyed) return
      this.timer = setTimeout(() => this.release(), MULTI_CLICK_MS)
    }

    release(): void {
      clearTimeout(this.timer)
      if (this.view.state.field(revealHold, false)) this.view.dispatch({ effects: holdReveal.of(false) })
    }

    destroy(): void {
      this.destroyed = true
      clearTimeout(this.timer)
    }
  },
  {
    eventHandlers: {
      mousedown(event) {
        if (event.button === 0) this.hold()
        return false
      },
      // A key means the person is editing now, and needs to see what they edit.
      keydown() {
        this.release()
        return false
      }
    }
  }
)
