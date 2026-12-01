/**
 * The text an IPC reply carries for an error. Only the message would survive
 * the trip, so a mistake in Stone's own code keeps its kind in front, which is
 * how the window tells a bug from a problem with a file.
 */

const CODE_MISTAKES = new Set(['TypeError', 'ReferenceError', 'RangeError'])

export function errorText(err: unknown): string {
  if (!(err instanceof Error)) return String(err)
  return CODE_MISTAKES.has(err.name) ? `${err.name}: ${err.message}` : err.message
}
