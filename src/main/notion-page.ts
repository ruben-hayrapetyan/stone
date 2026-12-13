/**
 * A page from a Notion export, read into a note: its properties as frontmatter, whichever export it came from.
 */

import { decodeEntities } from './html-entities'
import { notionProperty } from './notion-properties'

const PROPERTIES_TABLE = /<table\b[^>]*\bclass="(?:[^"]*\s)?properties(?:\s[^"]*)?"[^>]*>([\s\S]*?)<\/table>/i
const ROW = /<tr\b[^>]*>\s*<th\b[^>]*>([\s\S]*?)<\/th>\s*<td\b[^>]*>([\s\S]*?)<\/td>\s*<\/tr>/gi
// A multi-select's values stand side by side, each a span only its style draws apart (decision 410).
const NEXT_VALUE = /(<span\b[^>]*\bselected-value\b[^>]*>[^<]*<\/span>)(?=\s*<span\b[^>]*\bselected-value\b)/gi
const CHECKBOX = /<div\b[^>]*\bclass="[^"]*\bcheckbox-(on|off)\b[^"]*"[^>]*>\s*<\/div>/gi
// The HTML export writes a date as `@December 1, 2026`; the markdown export, without the `@`.
const DATE_MARK = /(<time\b[^>]*>)\s*@/gi

/**
 * The properties table at the top of a page in Notion's HTML export, read as frontmatter lines as the markdown
 * export's `Name: value` lines are, and the page without it. It came in as a table in the note's body, so the two
 * exports gave two notes (decision 500). A checkbox reads Yes or No, as the markdown export writes it.
 */
export function notionHtmlProperties(html: string): { properties: string[]; html: string } {
  const table = PROPERTIES_TABLE.exec(html)
  if (!table) return { properties: [], html }
  const properties = [...table[1].matchAll(ROW)].flatMap(([, name, value]) => {
    const line = notionProperty(textOf(name), textOf(valueHtml(value)))
    return line === null ? [] : [line]
  })
  return { properties, html: html.slice(0, table.index) + html.slice(table.index + table[0].length) }
}

/** A page's properties as its frontmatter block, or nothing when it has none. */
export function notionFrontmatter(properties: string[]): string {
  return properties.length > 0 ? `---\n${properties.join('\n')}\n---\n\n` : ''
}

function valueHtml(cell: string): string {
  return cell
    .replace(NEXT_VALUE, '$1, ')
    .replace(CHECKBOX, (_box, state: string) => (state === 'on' ? 'Yes' : 'No'))
    .replace(DATE_MARK, '$1')
}

function textOf(html: string): string {
  return decodeEntities(html.replace(/<[^>]*>/g, ''))
    .replace(/\s+/g, ' ')
    .trim()
}
