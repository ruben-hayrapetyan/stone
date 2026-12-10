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

/**
 * What a run's output pane held when its widget drew it: any output at all,
 * whether the run had finished, and the output itself, which the run store
 * replaces with a new list whenever it changes.
 */
export interface OutputSeen {
  shown: boolean
  done: boolean
  output: readonly unknown[]
}

/**
 * Whether a widget should bring its run's output into sight, from what it drew
 * last time (null on its first draw) and what it draws now. Output can land
 * below the window, where nothing says it came, so the widget reveals when
 * output first appears and when the run finishes. Electron can deliver a run's
 * result before the last of its output (see `run-routes`), so output that
 * changes after the finish is the finish too. Only what changes while the
 * widget is up counts: one rebuilt over old output stays put.
 */
export function revealDue(before: OutputSeen | null, now: OutputSeen): boolean {
  if (before === null || !now.shown) return false
  if (!before.shown) return true
  return now.done && (!before.done || now.output !== before.output)
}
