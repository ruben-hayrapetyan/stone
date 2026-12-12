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

/**
 * An edit made to the text as the editor holds it, written back with the endings the text had. The readers end a
 * line at `\n`, and a line ending in `\r` opened no code block and was no `tags:` key (decision 273). An edit that
 * changes nothing gives the text back as it was, so a note with mixed endings is not rewritten for nothing.
 */
export function editKeepingEndings(text: string, edit: (plain: string) => string): string {
  const plain = withLf(text)
  const edited = edit(plain)
  return edited === plain ? text : withEnding(edited, lineEndingOf(text))
}
