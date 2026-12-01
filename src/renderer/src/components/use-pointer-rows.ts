import { useEffect, useRef, type MouseEvent } from 'react'
import { pointerMoved, type Point } from '../lib/pointer-moved'

/** Row hover for a list the keyboard also moves through: a row takes the cursor only when the pointer moves onto it. */
export function usePointerRows(open: boolean, setCursor: (index: number) => void): (index: number) => (event: MouseEvent) => void {
  const last = useRef<Point | null>(null)
  useEffect(() => {
    if (open) last.current = null
  }, [open])
  return (index) => (event) => {
    const now = { x: event.clientX, y: event.clientY }
    const moved = pointerMoved(last.current, now)
    last.current = now
    if (moved) setCursor(index)
  }
}
