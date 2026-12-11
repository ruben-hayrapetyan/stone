/**
 * The line of plain text the palette shows under a note's name.
 *
 * Most notes begin with `# Their name`, so the excerpt began with the name the
 * row had just shown. A first heading that only repeats the name is left out,
 * here and in the editor, by the same rule.
 */

const HEADING = /^#[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/

const plainWords = (text: string): string => text.trim().replace(/\s+/g, ' ').toLocaleLowerCase()

/** Whether a heading's words are the note's name, whatever the case and spacing. */
export function headingNamesNote(heading: string, name: string): boolean {
  const words = plainWords(heading)
  return words !== '' && words === plainWords(name)
}

function fileName(relPath: string): string {
  return relPath.slice(relPath.lastIndexOf('/') + 1).replace(/\.md$/i, '')
}

function withoutRepeatedTitle(text: string, relPath: string): string {
  const lines = text.split('\n')
  let first = 0
  while (first < lines.length && lines[first].trim() === '') first++
  const heading = HEADING.exec(lines[first] ?? '')
  if (!heading || !headingNamesNote(heading[1], fileName(relPath))) return text
  return lines.slice(first + 1).join('\n')
}

/**
 * Up to 220 characters of a note's text, without its markdown, frontmatter, code, comments or repeated title.
 * Markup is taken off only where it is markup: every `*`, `_`, backtick and `>` went, so "x > 3" and
 * "my_var" came out changed, and a comment's words showed as text (decision 180).
 */
export function noteExcerpt(body: string, relPath: string): string {
  const cleaned = withoutRepeatedTitle(body.replace(/^---[\s\S]*?---/, ''), relPath)
    .replace(/```[\s\S]*?```/g, '')
    .replace(/<!--[\s\S]*?(?:-->|$)/g, '')
    .replace(/%%[\s\S]*?(?:%%|$)/g, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^[ \t]*(?:>[ \t]?)+/gm, '')
    .replace(/`([^`\n]*)`/g, '$1')
    .replace(/(\*\*|~~|==)(?=\S)(.*?\S)\1/g, '$2')
    .replace(/\*(?=\S)(.*?\S)\*/g, '$1')
    .replace(/(?<!\w)(__?)(?=\S)(.*?\S)\1(?!\w)/g, '$2')
    .replace(/!?\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, target: string, alias: string | undefined) => alias || target)
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s*[-*+]\s+\[[ xX/-]\]\s*/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
  return cleaned.slice(0, 220)
}
