import type { Extension } from '@codemirror/state'
import { EditorView, type KeyBinding } from '@codemirror/view'
import { armedAfter } from '../lib/tab-release'

/** Escape releases the Tab straight after it; see `lib/tab-release`. One per view. */
export function tabRelease(): { extension: Extension; escape: KeyBinding; takeRelease: () => boolean } {
  let armed = false
  return {
    extension: EditorView.domEventHandlers({
      keydown(event) {
        armed = armedAfter(armed, event.key)
        return false
      },
      // A click moves the caret, which is as much a change of mind as a key.
      mousedown() {
        armed = false
        return false
      }
    }),
    escape: {
      key: 'Escape',
      run: (view) => {
        armed = true
        view.dom.dispatchEvent(new CustomEvent('stone-tab-release'))
        return false
      }
    },
    takeRelease: () => {
      const was = armed
      armed = false
      return was
    }
  }
}
