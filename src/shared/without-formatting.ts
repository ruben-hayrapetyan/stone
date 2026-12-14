import { codeSpanText, inlineCodePattern, putEscapesBack, setEscapesAside } from './visible-text'

const HELD_CODE = /\u0000(\d+)\u0000/g

/**
 * An `_` or `__` around words, and not one inside a word, in any alphabet. Its edge was `\w`, which knows only A to
 * Z, so "мой_файл_тест" lost its underscores, in a note's title and to Clear formatting (decision 280).
 */
export const UNDERSCORE_EMPHASIS = /(?<![\p{L}\p{M}\p{N}_])(__?)(?=\S)(.*?\S)\1(?![\p{L}\p{M}\p{N}_])/gu

/**
 * A selection's text without its inline formatting, for the toolbar's Clear formatting. Code spans are held aside
 * first, so their ticks come off and nothing inside them changes, and a `*` or `_` counts as a mark only where it
 * opens and closes around words, as the excerpt reads them (decision 180). Any pair had counted, so
 * "my_var_name" lost its underscores, "2 * 3 * 4" its stars, and "`a*b*c`" came out "abc" (decision 243).
 */
export function withoutFormatting(text: string): string {
  return plainText(text, (mark) => `\\${mark}`)
}

/** The text without its formatting, an escaped mark written by `escaped`: as typed, or as the mark alone. */
function plainText(text: string, escaped: (mark: string) => string): string {
  const code: string[] = []
  const marks: string[] = []
  const hold = (span: string, ticks: string): string => `\u0000${code.push(codeSpanText(span, ticks)) - 1}\u0000`
  const unformatted = setEscapesAside(text.replaceAll('\u0000', '').replace(inlineCodePattern(), hold), marks)
    .replace(/(\*\*|~~|==)(?=\S)(.*?\S)\1/g, '$2')
    .replace(/\*(?=\S)(.*?\S)\*/g, '$1')
    .replace(UNDERSCORE_EMPHASIS, '$2')
    .replace(/<(u|sup|sub|b|i|s)>([\s\S]*?)<\/\1>/gi, '$2')
    // A colour is formatting too, and Tx is the one button that says so.
    .replace(/<span style="(?:color|background)[^"]*">([\s\S]*?)<\/span>/gi, '$1')
    .replace(/<mark(?: style="[^"]*")?>([\s\S]*?)<\/mark>/gi, '$1')
    .replace(/%%([\s\S]*?)%%/g, '$1')
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, target: string, alias?: string) => (alias ?? target).trim())
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
  return putEscapesBack(unformatted, marks, escaped).replace(HELD_CODE, (_, n: string) => code[Number(n)])
}

/**
 * A heading's words as the note shows them: marks and link markup off, and the block id it may end with. The
 * Outline and the palette list headings by these (decision 258), and the index names a note by its first heading's
 * (decision 259), so "# **Launch** plan" is "Launch plan" wherever the note is named.
 */
export function headingWords(text: string): string {
  return plainText(text.replace(/\s+\^[A-Za-z0-9-]+$/, ''), (mark) => mark).trim()
}
