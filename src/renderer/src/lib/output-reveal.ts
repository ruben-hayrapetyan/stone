/** A vertical extent on screen, as `getBoundingClientRect` gives it. */
export interface Span {
  top: number
  bottom: number
}

/**
 * How far to scroll down so a run's output, drawn under its block's bar, comes
 * into sight. Never so far that the bar leaves the top of the window: with
 * output taller than the window, its start is what matters. Nothing when the
 * bar is out of sight, since the reader has gone elsewhere and a finished run
 * should not pull them back.
 */
export function outputRevealDelta(view: Span, bar: Span, output: Span): number {
  if (bar.top < view.top || bar.top >= view.bottom) return 0
  const below = output.bottom - view.bottom
  if (below <= 0) return 0
  return Math.min(below, bar.top - view.top)
}
