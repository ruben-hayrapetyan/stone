/**
 * Opening a right-click menu from the keyboard, with Shift+F10 as in VS Code (decision 594). No key opened one, so the
 * branch item's menu and a tree row's were mouse-only.
 */

interface HeldKeys {
  key: string
  shiftKey: boolean
  ctrlKey: boolean
  altKey: boolean
  metaKey: boolean
}

export function opensMenu(event: HeldKeys): boolean {
  return event.key === 'F10' && event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey
}

/** Under the element, a little in from its left edge, or under its middle when it is narrower than that. */
export function menuPoint(rect: { left: number; bottom: number; width: number }): { x: number; y: number } {
  return { x: rect.left + Math.min(16, rect.width / 2), y: rect.bottom }
}
