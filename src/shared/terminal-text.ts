/**
 * Program output as a terminal shows it (decision 167). A progress bar writes `\r` to go back to the start of its
 * line and draws the line again; shown as written, every state of the bar ran together on one line.
 */
export function overwriteReturns(text: string): string {
  if (!text.includes('\r')) return text
  return text.split('\n').map(overwriteLine).join('\n')
}

/** Each write after a return goes over the start of the line, leaving the rest of a longer one, as in a terminal. */
function overwriteLine(line: string): string {
  // A return just before the line's end is a Windows line ending, not a write over the line.
  const ending = line.endsWith('\r') ? '\r' : ''
  const writes = line.slice(0, line.length - ending.length).split('\r')
  return writes.reduce((shown, write) => write + shown.slice(write.length), '') + ending
}
