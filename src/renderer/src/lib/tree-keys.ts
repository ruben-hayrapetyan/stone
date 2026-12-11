import { useCallback, type RefObject } from 'react'

/**
 * Arrow-key navigation for the sidebar tree.
 *
 * The file tree was mouse-only: no `tabIndex`, no key handling, no roving
 * focus, in the panel people use more than any other. Obsidian's explorer is
 * fully navigable and it is the kind of thing you only notice is missing when
 * your hands are already on the keyboard.
 *
 * Rows are found in the DOM rather than threaded through the component tree,
 * because the tree renders through four mutually recursive components and
 * passing a focus index through all of them would touch every one of them to
 * express something the DOM already knows: document order is tree order.
 */

const ROW = '[data-treerow]'

function rows(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(ROW)].filter((el) => el.offsetParent !== null)
}

function focusRow(row: HTMLElement | undefined, root: HTMLElement): void {
  if (!row) return
  // Roving tabindex: exactly one row is in the tab order at a time, so Tab
  // leaves the tree rather than walking every note in the vault.
  for (const other of rows(root)) other.tabIndex = -1
  row.tabIndex = 0
  row.focus()
  row.scrollIntoView({ block: 'nearest' })
}

/** The twisty inside a folder row, which is what Left/Right operate. */
function twistyOf(row: HTMLElement): HTMLElement | null {
  return row.querySelector<HTMLElement>('.treerow__twist--btn')
}

/** What F2, Delete (or Mod+Backspace) and Mod+Z ask of the focused row, as in VS Code's explorer. */
export type RowAction = 'rename' | 'trash' | 'undo'

export function useTreeKeyboard(ref: RefObject<HTMLElement | null>, onRowAction: (row: HTMLElement, action: RowAction) => void) {
  return useCallback(
    (event: React.KeyboardEvent) => {
      const root = ref.current
      if (!root) return

      const all = rows(root)
      if (all.length === 0) return
      const current = (event.target as HTMLElement).closest<HTMLElement>(ROW)
      const index = current ? all.indexOf(current) : -1

      const go = (next: number): void => {
        event.preventDefault()
        focusRow(all[Math.max(0, Math.min(all.length - 1, next))], root)
      }

      switch (event.key) {
        case 'ArrowDown':
          return go(index + 1)
        case 'ArrowUp':
          return go(index - 1)
        case 'Home':
          return go(0)
        case 'End':
          return go(all.length - 1)

        case 'ArrowRight': {
          if (!current) return go(0)
          const twisty = twistyOf(current)
          event.preventDefault()
          // Closed folder opens; already-open folder steps into its first child,
          // which is the standard tree behaviour and why this is not just a toggle.
          if (twisty && twisty.getAttribute('aria-expanded') === 'false') twisty.click()
          else focusRow(all[index + 1], root)
          return
        }

        case 'ArrowLeft': {
          if (!current) return
          const twisty = twistyOf(current)
          event.preventDefault()
          if (twisty && twisty.getAttribute('aria-expanded') === 'true') {
            twisty.click()
            return
          }
          // Otherwise climb to the parent, which is the nearest row above at a
          // shallower indent. Depth is expressed as padding, so it is readable
          // without the component tree having to say so.
          const depthOf = (el: HTMLElement): number => parseFloat(el.style.paddingLeft || '0')
          const mine = depthOf(current)
          for (let i = index - 1; i >= 0; i--) {
            if (depthOf(all[i]) < mine) return focusRow(all[i], root)
          }
          return
        }

        case 'Enter':
        case ' ': {
          if (!current) return
          event.preventDefault()
          // A folder row is a div wrapping buttons; a note row is the button.
          const open = current.matches('button')
            ? current
            : current.querySelector<HTMLElement>('.treerow__label, .treerow__name')
          open?.click()
          return
        }

        // Undoes the last trash made here, as VS Code's explorer does (decision 170).
        case 'z': {
          if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return
          // The rename box lets Mod chords through for the app's shortcuts; its Mod+Z is its own undo.
          if ((event.target as HTMLElement).closest('input, textarea')) return
          event.preventDefault()
          onRowAction(current ?? all[0], 'undo')
          return
        }

        case 'F2':
        case 'Delete':
        case 'Backspace': {
          // Backspace alone is too easy to press while thinking the focus is somewhere it isn't.
          if (!current || (event.key === 'Backspace' && !event.metaKey && !event.ctrlKey)) return
          event.preventDefault()
          onRowAction(current, event.key === 'F2' ? 'rename' : 'trash')
          return
        }

        default:
          return
      }
    },
    [ref, onRowAction]
  )
}

/** Where a row is among those shown, to focus whichever row is there once it has gone. */
export function rowIndex(row: HTMLElement): { root: HTMLElement; index: number } | null {
  const root = row.closest<HTMLElement>('[role="tree"]')
  return root ? { root, index: rows(root).indexOf(row) } : null
}

/** The keys back in the tree after a row went, on the row now in its place, or the last row (decision 170). */
export function focusRowInPlace(place: { root: HTMLElement; index: number }): void {
  const all = rows(place.root)
  focusRow(all[Math.min(place.index, all.length - 1)], place.root)
}

/** Put the first row in the tab order, so Tab can reach the tree at all. */
export function seedTreeTabStop(root: HTMLElement | null): void {
  if (!root) return
  const all = rows(root)
  if (all.length === 0) return
  if (all.some((el) => el.tabIndex === 0)) return
  all[0].tabIndex = 0
}
