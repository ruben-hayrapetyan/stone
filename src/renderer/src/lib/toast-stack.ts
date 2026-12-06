/**
 * Which toasts stay on screen (decision 122). An error says something went
 * wrong that may need doing something about, so it stays until dismissed and
 * is never pushed out by a toast that is not one. Errors used to expire after
 * ten seconds like the rest, and the next "Saved" could push one off the stack.
 */

type Tone = 'info' | 'success' | 'error'

export function staysUntilDismissed(tone: Tone): boolean {
  return tone === 'error'
}

/** The stack with one more toast, kept to `max` by dropping the oldest that is not an error. */
export function stackToasts<T extends { tone: Tone }>(shown: T[], next: T, max: number): T[] {
  const all = [...shown, next]
  while (all.length > max) {
    const spare = all.findIndex((toast) => toast.tone !== 'error')
    // With nothing but errors, the oldest goes; the notification list still has it.
    all.splice(spare === -1 ? 0 : spare, 1)
  }
  return all
}
