/**
 * How the lines of notes and text files end (PROGRESS.md decision 147). The editor holds plain line breaks
 * whatever the file has, so text reaches it with LF and is written back with the ending the file already uses,
 * as VS Code keeps a file's own. A file that mixes them is written with the one most of its lines use.
 */
export type LineEnding = '\n' | '\r\n'

export function lineEndingOf(text: string | null): LineEnding {
  if (!text) return '\n'
  const crlf = text.split('\r\n').length - 1
  const lf = text.split('\n').length - 1 - crlf
  return crlf > lf ? '\r\n' : '\n'
}

/** The text as the editor holds it: a CR on its own breaks a line there too. */
export function withLf(text: string): string {
  return text.replace(/\r\n?/g, '\n')
}

export function withEnding(text: string, ending: LineEnding): string {
  const plain = withLf(text)
  return ending === '\n' ? plain : plain.replace(/\n/g, '\r\n')
}
