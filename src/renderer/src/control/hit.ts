/**
 * Where a click on an element would really land. An element can be inside the
 * window yet clipped by a scrolling list, or drawn under a sticky header, and a
 * click at its centre then reaches something else while reporting success.
 */
import { aimPoints, visiblePart, type Aim, type Rect } from '@shared/control-geometry'

const CLIPS_OVERFLOW = /auto|scroll|hidden|clip/

/** The window, and the inner box of every ancestor that cuts off overflow. */
export function clipsOf(el: Element): Rect[] {
  const clips: Rect[] = [{ x: 0, y: 0, width: innerWidth, height: innerHeight }]
  if (getComputedStyle(el).position === 'fixed') return clips
  for (let parent = el.parentElement; parent && parent !== document.documentElement; parent = parent.parentElement) {
    const style = getComputedStyle(parent)
    if (CLIPS_OVERFLOW.test(`${style.overflowX} ${style.overflowY}`)) {
      const box = parent.getBoundingClientRect()
      clips.push({ x: box.x + parent.clientLeft, y: box.y + parent.clientTop, width: parent.clientWidth, height: parent.clientHeight })
    }
    // Ancestors further out don't clip a fixed element.
    if (style.position === 'fixed') break
  }
  return clips
}

export function isScrolledAway(el: Element): boolean {
  return visiblePart(el.getBoundingClientRect(), clipsOf(el)) === null
}

/** Whether a pointer over `hit` is a pointer over `el`. */
function reaches(el: Element, hit: Element | null): boolean {
  if (!hit) return false
  if (hit === el || el.contains(hit)) return true
  // Pointer events pass through an element that ignores them, to its ancestor.
  return hit.contains(el) && getComputedStyle(el).pointerEvents === 'none'
}

export interface Aimed {
  point: { x: number; y: number } | null
  coveredBy: Element | null
}

/** The first point of `el` that a pointer would really reach, or what covers it. */
export function hitPoint(el: Element, aim: Aim): Aimed {
  let coveredBy: Element | null = null
  for (const point of aimPoints(el.getBoundingClientRect(), [...el.getClientRects()], clipsOf(el), aim)) {
    const hit = document.elementFromPoint(point.x, point.y)
    if (reaches(el, hit)) return { point, coveredBy: null }
    coveredBy ??= hit
  }
  return { point: null, coveredBy }
}
