/**
 * Lists the keyboard moves through (the palette, quick open) also follow the
 * pointer. Rows appearing or re-ranking under a pointer at rest fire mouse
 * events too, which moved the cursor off the row the keyboard was on, so Enter
 * opened something else. Only a pointer that has really moved takes a row.
 */

export interface Point {
  x: number
  y: number
}

/** Whether the pointer has moved since the last event seen; never for the first one. */
export function pointerMoved(last: Point | null, now: Point): boolean {
  return last !== null && (last.x !== now.x || last.y !== now.y)
}
