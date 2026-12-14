/**
 * Shift+F10 opens the right-click menu of what has focus, as in VS Code (PROGRESS.md decision 594, the third audit's
 * files-search 18). No key opened one, so the branch item's menu (decision 517) and a tree row's were mouse-only.
 */
import { describe, expect, it } from 'vitest'
import { menuPoint, opensMenu } from '../../src/renderer/src/lib/keyboard-menu'

const key = (name: string, held: Partial<Record<'shiftKey' | 'ctrlKey' | 'altKey' | 'metaKey', boolean>> = {}) => ({
  key: name,
  shiftKey: false,
  ctrlKey: false,
  altKey: false,
  metaKey: false,
  ...held
})

describe('the key that opens a right-click menu', () => {
  it('is Shift+F10', () => {
    expect(opensMenu(key('F10', { shiftKey: true }))).toBe(true)
  })

  it('is not F10 alone, which steps over in the debugger, nor with another key held', () => {
    expect(opensMenu(key('F10'))).toBe(false)
    for (const other of ['ctrlKey', 'altKey', 'metaKey'] as const) {
      expect(opensMenu(key('F10', { shiftKey: true, [other]: true }))).toBe(false)
    }
    expect(opensMenu(key('F9', { shiftKey: true }))).toBe(false)
  })
})

describe('where a menu opened from the keyboard appears', () => {
  it('is under the element, a little in from its left edge', () => {
    expect(menuPoint({ left: 40, bottom: 120, width: 200 })).toEqual({ x: 56, y: 120 })
  })

  it('is under the middle of an element narrower than that', () => {
    expect(menuPoint({ left: 40, bottom: 120, width: 20 })).toEqual({ x: 50, y: 120 })
  })
})
