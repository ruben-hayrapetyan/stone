import type { CanvasNode } from '@shared/types'
import type { Box, View } from './canvas-place'

/** A card's place on the board, by id. */
export interface PlacedCard extends Box {
  id: string
}

export type Way = 'left' | 'right' | 'up' | 'down'

const ARROWS: Record<string, Way> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' }

export function arrowWay(key: string): Way | null {
  return ARROWS[key] ?? null
}

/** How far a step that way moves a card. */
export function nudge(way: Way, step: number): { x: number; y: number } {
  if (way === 'left' || way === 'right') return { x: way === 'left' ? -step : step, y: 0 }
  return { x: 0, y: way === 'up' ? -step : step }
}

interface Point {
  x: number
  y: number
}

const middle = (card: Box): Point => ({ x: card.x + card.width / 2, y: card.y + card.height / 2 })

/** How far one point lies from another that way, and how far to the side of it. */
function offset(here: Point, there: Point, way: Way): { ahead: number; aside: number } {
  const dx = there.x - here.x
  const dy = there.y - here.y
  if (way === 'left') return { ahead: -dx, aside: Math.abs(dy) }
  if (way === 'right') return { ahead: dx, aside: Math.abs(dy) }
  if (way === 'up') return { ahead: -dy, aside: Math.abs(dx) }
  return { ahead: dy, aside: Math.abs(dx) }
}

/**
 * The card an arrow goes to from a card: of those whose middle lies that way, the nearest, a step aside counting
 * twice a step ahead, so a card straight that way is taken before a nearer one off to the side.
 */
export function cardTowards(cards: PlacedCard[], from: string, way: Way): string | null {
  const start = cards.find((card) => card.id === from)
  if (!start) return null
  let best: { id: string; cost: number } | null = null
  for (const card of cards) {
    const { ahead, aside } = offset(middle(start), middle(card), way)
    if (ahead <= 0) continue
    const cost = ahead + 2 * aside
    if (!best || cost < best.cost) best = { id: card.id, cost }
  }
  return best?.id ?? null
}

/** The card the board's one Tab stop is on: the first card chosen that is still there, or else the top-left one. */
export function tabStop(cards: PlacedCard[], chosen: string[]): string | null {
  const kept = chosen.find((id) => cards.some((card) => card.id === id))
  if (kept) return kept
  const first = [...cards].sort((a, b) => a.y - b.y || a.x - b.x)[0]
  return first?.id ?? null
}

/**
 * The view once the keys reach a card: as it was while the card is wholly on the screen, or else with the card in
 * its middle. A card reached off the screen was focused where nobody could see it.
 */
export function viewShowing(view: View, screen: { width: number; height: number }, card: Box): View {
  const left = view.x + card.x * view.zoom
  const top = view.y + card.y * view.zoom
  const fitsAcross = left >= 0 && left + card.width * view.zoom <= screen.width
  const fitsDown = top >= 0 && top + card.height * view.zoom <= screen.height
  if (fitsAcross && fitsDown) return view
  const { x, y } = middle(card)
  return { x: screen.width / 2 - x * view.zoom, y: screen.height / 2 - y * view.zoom, zoom: view.zoom }
}

/** What a card is called to a screen reader, which reads it when the keys reach it. */
export function cardLabel(card: CanvasNode): string {
  if (card.type === 'text') {
    const first = card.text.split('\n').find((line) => line.trim() !== '')
    return first ? `Text card: ${first.trim()}` : 'Empty text card'
  }
  if (card.type === 'file') return `Card for ${card.file}`
  if (card.type === 'link') return `Card for ${card.url}`
  return card.label ? `Group: ${card.label}` : 'Group'
}
