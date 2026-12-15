import { round, wireControls } from './svg'

/** A box's place in the figure. */
export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

type Point = { x: number; y: number }

/** A wire as the cubic it is drawn as. */
export interface Curve {
  from: Point
  c1: Point
  c2: Point
  to: Point
}

const SAMPLES = 32
/** Room kept between a wire and a box it passes. */
const MARGIN = 4
/** How far a wire may dip under what is in its way. */
const DIPS = [40, 60, 80, 100, 130, 160, 200]
/** How steeply, from below, it may come up into its box. */
const LIFTS = [0, 20, 40, 60, 80, 100, 120]
/** How far the arrival runs into the side it enters. */
const ARRIVAL = 28

/** Points along the curve. */
function along({ from, c1, c2, to }: Curve): Point[] {
  return Array.from({ length: SAMPLES + 1 }, (_, i) => {
    const t = i / SAMPLES
    const u = 1 - t
    const at = (a: number, b: number, c: number, d: number): number =>
      u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d
    return { x: at(from.x, c1.x, c2.x, to.x), y: at(from.y, c1.y, c2.y, to.y) }
  })
}

/** Whether the curve runs through any of `boxes`, or close enough to seem to. */
export function curveCrosses(curve: Curve, boxes: readonly Rect[]): boolean {
  return along(curve).some((p) =>
    boxes.some((b) => p.x > b.x - MARGIN && p.x < b.x + b.w + MARGIN && p.y > b.y - MARGIN && p.y < b.y + b.h + MARGIN)
  )
}

/** The lowest point the curve reaches, for the figure to make room below for it. */
export function curveLowest(curve: Curve): number {
  return Math.max(...along(curve).map((p) => p.y))
}

/** The curve as an SVG path. */
export function curvePath({ from, c1, c2, to }: Curve): string {
  const at = (p: Point): string => `${round(p.x)} ${round(p.y)}`
  return `M ${at(from)} C ${at(c1)}, ${at(c2)}, ${at(to)}`
}

/** The plain wire from `from` to `to`, as `wire` draws it. */
export function plainCurve(from: Point, to: Point): Curve {
  return { from, ...wireControls(from, to, 0), to }
}

/**
 * A wire into a box's left side that keeps clear of `boxes`, or null when the plain wire already does or no shape tried
 * gets clear. Drawn straight, a variable's arrow to an object behind another ran through that one and seemed to point
 * at it (decision 648). The wire dips under what is in its way and comes up into the same point the plain wire reaches,
 * so it still meets the object's header; the shape that dips least and arrives least steeply wins.
 */
export function clearCurve(from: Point, to: Point, boxes: readonly Rect[]): Curve | null {
  if (!curveCrosses(plainCurve(from, to), boxes)) return null
  let best: { curve: Curve; cost: number } | null = null
  for (const lift of LIFTS) {
    for (const dip of DIPS) {
      const c1 = { x: (from.x + to.x) / 2, y: from.y + dip }
      const curve = { from, c1, c2: { x: to.x - ARRIVAL, y: to.y + lift }, to }
      const cost = Math.max(dip, lift)
      if ((best === null || cost < best.cost) && !curveCrosses(curve, boxes)) best = { curve, cost }
    }
  }
  return best?.curve ?? null
}
