import { useEffect, useRef, type Dispatch, type RefObject, type SetStateAction } from 'react'
import type { CanvasData, CanvasNode } from '@shared/types'
import { carried } from '../lib/canvas-groups'
import { composing } from '../lib/composing'
import { arrowWay, cardTowards, nudge, tabStop, viewShowing } from '../lib/canvas-keys'
import type { View } from '../lib/canvas-place'

/**
 * A board's cards from the keyboard (decision 618, the fourth audit's settings-keys 1): the board is one Tab stop, on
 * a card; the arrows go from card to card, Shift and an arrow moves the card a step, Enter opens or edits it. Tab went
 * to four invisible ports on every card, which took a drag alone, and no key reached a card.
 */
export function useCardKeys({
  data,
  selected,
  setSelected,
  setChosenArrow,
  setView,
  save,
  surface,
  step
}: {
  data: CanvasData
  selected: string[]
  setSelected: Dispatch<SetStateAction<string[]>>
  setChosenArrow: (arrow: string | null) => void
  setView: Dispatch<SetStateAction<View>>
  save: (next: CanvasData) => void
  surface: RefObject<HTMLDivElement | null>
  step: number
}) {
  const stop = tabStop(data.nodes, selected)
  /** A text card written in after Enter, which has the keys back when it is left with Escape. */
  const writingFromKeys = useRef<string | null>(null)
  /** A card in focus was removed: the keys go on to the board's Tab stop, and not to the page. */
  const keysToBoard = useRef(false)

  const focusCard = (id: string): void => {
    const card = surface.current?.querySelector<HTMLElement>(`.cnode[data-node-id="${CSS.escape(id)}"]`)
    card?.focus({ preventScroll: true })
  }

  useEffect(() => {
    if (!keysToBoard.current) return
    keysToBoard.current = false
    if (stop) focusCard(stop)
  })

  return {
    stop,

    /** A card the keys reach is chosen, and the view moves to show it; a click chose it already, and keeps the view. */
    focused(event: React.FocusEvent<HTMLElement>, node: CanvasNode): void {
      const frame = surface.current
      if (event.target !== event.currentTarget || !frame) return
      // Focus scrolls the board's frame to a card out of it, which moved the cards away from the pointer.
      frame.scrollTo(0, 0)
      setSelected((now) => (now.includes(node.id) ? now : [node.id]))
      setChosenArrow(null)
      if (!event.currentTarget.matches(':focus-visible')) return
      setView((v) => viewShowing(v, frame.getBoundingClientRect(), node))
    },

    pressed(event: React.KeyboardEvent<HTMLElement>, node: CanvasNode, open: () => void): void {
      if (event.target !== event.currentTarget || composing(event.nativeEvent)) return
      if (event.key === 'Enter') {
        event.preventDefault()
        writingFromKeys.current = node.id
        open()
        return
      }
      const way = arrowWay(event.key)
      if (!way || event.altKey || event.metaKey || event.ctrlKey) return
      event.preventDefault()
      if (!event.shiftKey) {
        const next = cardTowards(data.nodes, node.id, way)
        if (next) focusCard(next)
        return
      }
      // A group carries the cards inside it, as a drag does (decision 326).
      const by = nudge(way, step)
      const moving = new Set(carried([node.id], data.nodes))
      save({ ...data, nodes: data.nodes.map((n) => (moving.has(n.id) ? { ...n, x: n.x + by.x, y: n.y + by.y } : n)) })
    },

    doneWriting(id: string): void {
      if (writingFromKeys.current !== id) return
      writingFromKeys.current = null
      focusCard(id)
    },

    /** A click on the board, or on a card: the writing it ends was not left with the keys. */
    leftWriting(): void {
      writingFromKeys.current = null
    },

    toBoardAfterRemoval(fromCard: boolean): void {
      keysToBoard.current = fromCard
    }
  }
}
