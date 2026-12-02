/**
 * Mod+L: the lines a selection touches, whole, with their line breaks; and
 * when the selection is already whole lines, the next line as well, so that
 * pressing it again grows the selection as VS Code's does. CodeMirror's own
 * selectLine selected the same line again.
 */
export function selectLines(text: string, from: number, to: number): [number, number] {
  // lastIndexOf treats a negative start as 0, which would find a break at 0 that is after the caret.
  const start = from === 0 ? 0 : text.lastIndexOf('\n', from - 1) + 1
  const endsAfterBreak = to > from && text[to - 1] === '\n'
  const wholeLines = to > from && from === start && (endsAfterBreak || to === text.length)
  // A selection ending just after a line break touches only the lines before it, unless it is to grow.
  const searchFrom = !wholeLines && endsAfterBreak ? to - 1 : to
  const lineBreak = text.indexOf('\n', searchFrom)
  return [start, lineBreak === -1 ? text.length : lineBreak + 1]
}
