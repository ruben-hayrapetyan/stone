import { useEffect, type RefObject } from 'react'
import { hiddenSides, wheelAlongStrip } from '../lib/tab-strip'

/**
 * A mouse wheel over the tab strip moves along it, and each end is marked,
 * for its fade, while tabs are hidden past it.
 */
export function useTabStrip(strip: RefObject<HTMLDivElement | null>, tabCount: number): void {
  useEffect(() => {
    const el = strip.current
    if (!el) return
    const mark = (): void => {
      const sides = hiddenSides(el)
      el.dataset.hiddenLeft = String(sides.left)
      el.dataset.hiddenRight = String(sides.right)
    }
    // Not passive: an up-and-down wheel taken here must not also scroll the page.
    const wheel = (event: WheelEvent): void => {
      const along = wheelAlongStrip(event, el.clientWidth)
      if (along === null || el.scrollWidth <= el.clientWidth) return
      event.preventDefault()
      el.scrollLeft += along
    }
    mark()
    el.addEventListener('scroll', mark, { passive: true })
    el.addEventListener('wheel', wheel, { passive: false })
    const resize = new ResizeObserver(mark)
    resize.observe(el)
    return () => {
      el.removeEventListener('scroll', mark)
      el.removeEventListener('wheel', wheel)
      resize.disconnect()
    }
  }, [strip, tabCount])
}
