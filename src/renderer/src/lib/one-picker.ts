import { useEffect, useRef } from 'react'

/**
 * One picker at a time, as VS Code shows one quick pick (PROGRESS.md decision 150): a picker that opens closes
 * the one open before it, which puts back whatever that one was showing, as its Escape would.
 */

let current: { close: () => void } | null = null

export function useOnePicker(open: boolean, close: () => void): void {
  const latest = useRef(close)
  latest.current = close
  useEffect(() => {
    if (!open) return
    const mine = { close: () => latest.current() }
    const before = current
    current = mine
    before?.close()
    return () => {
      if (current === mine) current = null
    }
  }, [open])
}
