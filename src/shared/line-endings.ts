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

/**
 * Older Windows Notepad, and some exporters, start a UTF-8 file with this. It is no part of the text: before a
 * heading it made the line a paragraph, and before `---` it hid the frontmatter from the readers (decision 284);
 * JSON refuses it, so a settings file or a canvas saved in Notepad could not be read (decision 285).
 */
const BYTE_ORDER_MARK = '\uFEFF'

export function withoutByteOrderMark(text: string): string {
  return text.startsWith(BYTE_ORDER_MARK) ? text.slice(1) : text
}

/** The text as the editor holds it: a CR on its own breaks a line there too, and a byte-order mark is dropped. */
export function withLf(text: string): string {
  return withoutByteOrderMark(text.replace(/\r\n?/g, '\n'))
}

/** Text as the editor holds it, written as the file that held `previous` was: its line endings, and its mark if it had one. */
export function writtenLike(text: string, previous: string | null): string {
  const mark = previous?.startsWith(BYTE_ORDER_MARK) ? BYTE_ORDER_MARK : ''
  return mark + withEnding(text, lineEndingOf(previous))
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
  return edited === plain ? text : writtenLike(edited, text)
}
