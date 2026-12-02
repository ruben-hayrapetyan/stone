import type { PointerEvent, RefObject } from 'react'
import { useStone } from '../store'
import { columnsOf } from '../lib/pane-grid'

/**
 * The dividers between splits: between columns they set widths, between panes
 * stacked in a column they set heights. Double-click evens them out.
 */

/** Below this share of a pair a pane is thinner, or shorter, than the text it holds. */
const LEAST_SHARE = 0.35

function dragPair(event: PointerEvent<HTMLDivElement>, sizes: number[], index: number, length: number, vertical: boolean, apply: (next: number[]) => void): void {
  if (event.button !== 0) return
  event.preventDefault()
  const start = vertical ? event.clientY : event.clientX
  const total = sizes.reduce((sum, n) => sum + n, 0)
  const pair = sizes[index - 1] + sizes[index]
  // One weight unit is what a pane of weight 1 gets, so pixels convert cleanly.
  const unit = length / (total || 1)
  const min = Math.min(LEAST_SHARE, pair / 2)

  const move = (e: globalThis.PointerEvent): void => {
    const delta = ((vertical ? e.clientY : e.clientX) - start) / unit
    const first = Math.max(min, Math.min(pair - min, sizes[index - 1] + delta))
    const next = [...sizes]
    next[index - 1] = first
    next[index] = pair - first
    apply(next)
  }
  const stop = (): void => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', stop)
    document.body.classList.remove('is-resizing', 'is-resizing-rows')
  }
  document.body.classList.add(vertical ? 'is-resizing-rows' : 'is-resizing')
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', stop)
}

const columnWidths = (): number[] => {
  const panes = useStone.getState().panes
  return columnsOf(panes).map((column) => panes[column.panes[0]].size)
}

export function ColumnDivider({ index, row }: { index: number; row: RefObject<HTMLDivElement | null> }) {
  const setPaneSizes = useStone((s) => s.setPaneSizes)
  return (
    <div
      className="panes__divider"
      role="separator"
      aria-orientation="vertical"
      aria-label="Drag to resize the panes, or double-click to even them out"
      onPointerDown={(event) => row.current && dragPair(event, columnWidths(), index, row.current.clientWidth, false, setPaneSizes)}
      onDoubleClick={() => setPaneSizes(columnWidths().map(() => 1))}
    />
  )
}

export function RowDivider({ column, index, box }: { column: number; index: number; box: RefObject<HTMLDivElement | null> }) {
  const setPaneHeights = useStone((s) => s.setPaneHeights)
  const heights = (): number[] => {
    const panes = useStone.getState().panes
    return columnsOf(panes)[column].panes.map((i) => panes[i].height ?? 1)
  }
  const apply = (next: number[]): void => setPaneHeights(column, next)
  return (
    <div
      className="panes__divider panes__divider--row"
      role="separator"
      aria-orientation="horizontal"
      aria-label="Drag to resize the stacked panes, or double-click to even them out"
      onPointerDown={(event) => box.current && dragPair(event, heights(), index, box.current.clientHeight, true, apply)}
      onDoubleClick={() => apply(heights().map(() => 1))}
    />
  )
}
