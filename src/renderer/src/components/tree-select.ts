import { useRef, type RefObject } from 'react'
import { IS_MAC } from '../lib/keys'
import type { Row } from '../lib/tree-multi'
import { clickTreeRow, isSelected, useTreeSelection } from '../tree-selection'

/**
 * What clicks and keys in the file tree select, as in VS Code's explorer
 * (decision 121). Handled on the tree as a whole, in the capture phase, so the
 * rows themselves keep doing what a plain click on them does.
 */

function rowOf(target: EventTarget | null): Row | null {
  const el = (target as HTMLElement | null)?.closest<HTMLElement>('[data-treerow]')
  const kind = el?.dataset.kind
  const path = el?.dataset.path
  return path !== undefined && (kind === 'note' || kind === 'folder') ? { kind, path } : null
}

export function useTreeSelect(tree: RefObject<HTMLElement | null>) {
  // A mouse press focuses a row before its click arrives; the click decides the selection, not that focus.
  const pressing = useRef(false)
  const extending = useRef(false)

  const order = (): Row[] =>
    [...(tree.current?.querySelectorAll<HTMLElement>('[data-treerow]') ?? [])]
      .filter((el) => el.offsetParent !== null)
      .flatMap((el) => rowOf(el) ?? [])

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
      if (!toggle && !event.shiftKey) return clickTreeRow(row, 'plain', order())
      // Selecting is all a modified click does: it neither opens the note nor folds the folder.
      event.preventDefault()
      event.stopPropagation()
      clickTreeRow(row, toggle ? 'toggle' : 'range', order())
    },
    /** A right-click on a row outside the selection is about that row alone. */
    onContextMenuCapture: (event: React.MouseEvent): void => {
      const row = rowOf(event.target)
      if (row && !isSelected(useTreeSelection.getState(), row.kind, row.path)) clickTreeRow(row, 'plain', order())
    },
    /** Focus moved by the keyboard selects the row, and with Shift held, the range up to it. */
    onFocus: (event: React.FocusEvent): void => {
      const row = rowOf(event.target)
      if (row && !pressing.current) clickTreeRow(row, extending.current ? 'range' : 'plain', order())
    },
    /** Wraps the tree's key handler, to know when an arrow key it handles had Shift held. */
    withShift:
      (onKeyDown: (event: React.KeyboardEvent) => void) =>
      (event: React.KeyboardEvent): void => {
        extending.current = event.shiftKey && (event.key === 'ArrowDown' || event.key === 'ArrowUp')
        onKeyDown(event)
        extending.current = false
      }
  }
}
