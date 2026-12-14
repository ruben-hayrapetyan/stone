import { menuPoint, opensMenu } from './lib/keyboard-menu'

/** A field or the editor, whose menu is Electron's own. */
function isTextEditing(el: HTMLElement): boolean {
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable
}

/**
 * Opens the right-click menu of what has focus on Shift+F10 (decision 594). Fields and the editor are left alone:
 * their menu, with spelling and a working Cut and Paste, is one only the main process raises, and Chromium raises it
 * on Shift+F10 itself on Windows and Linux. Returns what stops it.
 */
export function followMenuKey(): () => void {
  const onKey = (event: KeyboardEvent): void => {
    if (!opensMenu(event)) return
    const focused = document.activeElement
    if (!(focused instanceof HTMLElement) || focused === document.body || isTextEditing(focused)) return
    // Chromium on Windows and Linux would open the menu too.
    event.preventDefault()
    const { x, y } = menuPoint(focused.getBoundingClientRect())
    const opening = { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 2 }
    focused.dispatchEvent(new MouseEvent('contextmenu', opening))
  }
  window.addEventListener('keydown', onKey)
  return () => window.removeEventListener('keydown', onKey)
}
