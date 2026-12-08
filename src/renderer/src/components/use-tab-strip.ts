import { useEffect, type RefObject } from 'react'
import { hiddenSides, wheelAlongStrip } from '../lib/tab-strip'

/**
 * A mouse wheel over the tab strip moves along it, and each end is marked,
 * for its fade, while tabs are hidden past it. A strip that narrows, as when
 * the side panel opens, brings its active tab back into sight: it kept its
 * scroll and could leave that tab past its end (decision 125).
 */
export function useTabStrip(
  strip: RefObject<HTMLDivElement | null>,
  tabCount: number,
  activeTab: RefObject<HTMLDivElement | null>
): void {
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
    let width = el.clientWidth
    const resized = (): void => {
      if (el.clientWidth !== width) {
        width = el.clientWidth
        activeTab.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      }
      mark()
    }
    mark()
    el.addEventListener('scroll', mark, { passive: true })
    el.addEventListener('wheel', wheel, { passive: false })
    const resize = new ResizeObserver(resized)
    resize.observe(el)
    return () => {
      el.removeEventListener('scroll', mark)
      el.removeEventListener('wheel', wheel)
      resize.disconnect()
    }
  }, [strip, tabCount, activeTab])
}
