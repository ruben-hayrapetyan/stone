/** Mouse input as the sequence of events Chromium's input domain takes. */

export type Button = 'left' | 'right' | 'middle'

export interface MouseEvent {
  type: 'mouseMoved' | 'mousePressed' | 'mouseReleased'
  x: number
  y: number
  modifiers: number
  button?: Button
  buttons?: number
  clickCount?: number
}

interface Point {
  x: number
  y: number
}

const BUTTON_BITS: Record<Button, number> = { left: 1, right: 2, middle: 4 }

/** A click of `count` presses, numbered as a browser numbers a double or triple click. */
export function clickEvents(at: Point, options: { button?: Button; count?: number; modifiers?: number } = {}): MouseEvent[] {
  const button = options.button ?? 'left'
  const count = options.count ?? 1
  const modifiers = options.modifiers ?? 0
  if (!Number.isInteger(count) || count < 1) throw new Error('A click count is a whole number from 1')
  const events: MouseEvent[] = [{ type: 'mouseMoved', x: at.x, y: at.y, modifiers }]
  for (let clickCount = 1; clickCount <= count; clickCount++) {
    const press = { x: at.x, y: at.y, button, clickCount, modifiers }
    events.push({ type: 'mousePressed', ...press, buttons: BUTTON_BITS[button] }, { type: 'mouseReleased', ...press, buttons: 0 })
  }
  return events
}

/** Equal steps from one point to another, ending exactly on it. */
export function straightPath(from: Point, to: Point, steps: number): Point[] {
  const count = Number.isInteger(steps) && steps >= 1 ? steps : 1
  return Array.from({ length: count }, (_, i) => ({
    x: Math.round(from.x + ((to.x - from.x) * (i + 1)) / count),
    y: Math.round(from.y + ((to.y - from.y) * (i + 1)) / count)
  }))
}

/** How far the pointer moves after pressing, to pass the threshold at which a press becomes a drag. */
export const DRAG_NUDGE = 6

/** A drag with the left button held, for anything that is not an HTML drag: resizers, canvases, text selection. */
export function dragMoves(from: Point, to: Point, steps: number, modifiers: number): MouseEvent[] {
  const start = { x: from.x + DRAG_NUDGE, y: from.y + DRAG_NUDGE }
  const held = { button: 'left' as const, buttons: 1, modifiers }
  return [
    { type: 'mouseMoved', x: from.x, y: from.y, modifiers, buttons: 0 },
    { type: 'mousePressed', x: from.x, y: from.y, clickCount: 1, ...held },
    { type: 'mouseMoved', ...start, ...held },
    ...straightPath(start, to, steps).map((p): MouseEvent => ({ type: 'mouseMoved', ...p, ...held })),
    { type: 'mouseReleased', x: to.x, y: to.y, button: 'left', buttons: 0, clickCount: 1, modifiers }
  ]
}

/** How often a hand held still over a drop target is reported, as Chromium does about every 50 ms. */
export const HOLD_BEAT_MS = 50

/** How many dragOver beats hold a drag over its target for this long before the drop. */
export function holdBeats(pauseMs: number | undefined): number {
  if (!pauseMs || !(pauseMs > 0)) return 0
  return Math.ceil(pauseMs / HOLD_BEAT_MS)
}
