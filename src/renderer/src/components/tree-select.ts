import { useEffect, useRef, type RefObject } from 'react'
import { IS_MAC } from '../lib/keys'
import type { Row } from '../lib/tree-multi'
import { clickTreeRow, isSelected, keepDrawnRows, selectAllRows, selectTreeRow, useTreeSelection } from '../tree-selection'

/**
 * What clicks and keys in the file tree select, as in VS Code's explorer
 * (decision 121). Handled on the tree as a whole, in the capture phase, so the
 * rows themselves keep doing what a plain click on them does.
 */

function rowOf(target: EventTarget | null): Row | null {
  const el = (target as HTMLElement | null)?.closest<HTMLElement>('[data-treerow]')
  const kind = el?.dataset.kind
  const path = el?.dataset.path
  return path !== undefined && (kind === 'note' || kind === 'board' || kind === 'folder') ? { kind, path } : null
}

export function useTreeSelect(tree: RefObject<HTMLElement | null>) {
  // A mouse press focuses a row before its click arrives; the click decides the selection, not that focus.
  const pressing = useRef(false)
  const extending = useRef(false)

  // Favourites are copies of rows in the tree, so a range or ⌘A keeps to the part of the tree it starts in.
  const order = (from: EventTarget | null): Row[] => {
    const section = (from as HTMLElement | null)?.closest('[data-section]') ?? null
    return [...(tree.current?.querySelectorAll<HTMLElement>('[data-treerow]') ?? [])]
      .filter((el) => el.offsetParent !== null && el.closest('[data-section]') === section)
      .flatMap((el) => rowOf(el) ?? [])
  }

  // After each drawing of the tree, rows a collapsed folder or the filter took away leave the selection.
  useEffect(() => {
    const root = tree.current
    if (!root) return
    keepDrawnRows((row) => root.querySelector(`[data-treerow][data-kind="${row.kind}"][data-path="${CSS.escape(row.path)}"]`) !== null)
  })

  return {
    onMouseDownCapture: (): void => {
      pressing.current = true
    },
    onMouseUpCapture: (): void => {
      pressing.current = false
    },
    onClickCapture: (event: React.MouseEvent): void => {
      const row = rowOf(event.target)
      if (!row) return
      const toggle = IS_MAC ? event.metaKey : event.ctrlKey
      if (!toggle && !event.shiftKey) return clickTreeRow(row, 'plain', order(event.target))
      // Selecting is all a modified click does: it neither opens the note nor folds the folder.
      event.preventDefault()
      event.stopPropagation()
      clickTreeRow(row, toggle ? 'toggle' : 'range', order(event.target))
    },
    /** A right-click on a row outside the selection is about that row alone. */
    onContextMenuCapture: (event: React.MouseEvent): void => {
      const row = rowOf(event.target)
      if (row && !isSelected(useTreeSelection.getState(), row.kind, row.path)) clickTreeRow(row, 'plain', order(event.target))
    },
    /** Focus moved by the keyboard selects the row, and with Shift held, the range up to it. */
    onFocus: (event: React.FocusEvent): void => {
      const row = rowOf(event.target)
      if (row && !pressing.current) clickTreeRow(row, extending.current ? 'range' : 'plain', order(event.target))
    },
    /**
     * Wraps the tree's key handler, to know when an arrow key it handles had Shift held. ⌘A selects every row
     * and Escape goes back to the focused one, as in VS Code's explorer.
     */
    withShift:
      (onKeyDown: (event: React.KeyboardEvent) => void) =>
      (event: React.KeyboardEvent): void => {
        const row = rowOf(event.target)
        const mod = IS_MAC ? event.metaKey : event.ctrlKey
        if (row && mod && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'a') {
          event.preventDefault()
          return selectAllRows(order(event.target))
        }
        if (row && event.key === 'Escape' && useTreeSelection.getState().rows.length > 1) {
          event.preventDefault()
          return selectTreeRow(row)
        }
        extending.current = event.shiftKey && (event.key === 'ArrowDown' || event.key === 'ArrowUp')
        onKeyDown(event)
        extending.current = false
      }
  }
}
