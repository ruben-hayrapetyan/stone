/**
 * What accepting a `[[link]]` suggestion writes. Typing `[[` closes the link at
 * once, and accepting used to leave the caret before that `]]`, so the next
 * words went inside the link and Enter split it across two lines.
 */
export function linkInsertion(label: string, textAfter: string): { insert: string; caret: number } {
  const closing = textAfter.startsWith(']]') ? '' : textAfter.startsWith(']') ? ']' : ']]'
  return { insert: `${label}${closing}`, caret: label.length + 2 }
}
