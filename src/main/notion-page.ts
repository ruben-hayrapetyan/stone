/**
 * A page from a Notion export, read into a note: its properties as frontmatter, whichever export it came from.
 */

import { escapeHtml } from '@shared/markdown-html'
import { decodeEntities } from './html-entities'
import { notionProperty } from './notion-properties'

const PROPERTIES_TABLE = /<table\b[^>]*\bclass="(?:[^"]*\s)?properties(?:\s[^"]*)?"[^>]*>([\s\S]*?)<\/table>/i
const ROW = /<tr\b[^>]*>\s*<th\b[^>]*>([\s\S]*?)<\/th>\s*<td\b[^>]*>([\s\S]*?)<\/td>\s*<\/tr>/gi
// A multi-select's values stand side by side, each a span only its style draws apart (decision 410).
const NEXT_VALUE = /(<span\b[^>]*\bselected-value\b[^>]*>[^<]*<\/span>)(?=\s*<span\b[^>]*\bselected-value\b)/gi
const CHECKBOX = /<div\b[^>]*\bclass="[^"]*\bcheckbox-(on|off)\b[^"]*"[^>]*>\s*<\/div>/gi
// The HTML export writes a date as `@December 1, 2026`; the markdown export, without the `@`.
const DATE_MARK = /(<time\b[^>]*>)\s*@/gi
const LINK = /<a\b[^>]*\bhref="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi

const HEADER_ICON = /<div\b[^>]*\bclass="[^"]*\bpage-header-icon\b[^"]*"[^>]*>[\s\S]*?<\/div>/gi
const ICON_CLASS = String.raw`\bclass="[^"]*\bicon\b[^"]*"`
const ICON = new RegExp(String.raw`<span\b[^>]*${ICON_CLASS}[^>]*>[\s\S]*?</span>|<img\b[^>]*${ICON_CLASS}[^>]*>`, 'gi')
const WHOLE_LINK = /<a\b[^>]*>[\s\S]*?<\/a>/gi
// Notion draws a toggle heading as a toggle whose words are a heading's size, 1.875em, 1.5em or 1.25em.
const TOGGLE_HEADING = new RegExp(
  String.raw`<summary\b[^>]*\bstyle="[^"]*\bfont-size:\s*(1\.875|1\.5|1\.25)em\b[^"]*"[^>]*>([\s\S]*?)<\/summary>`,
  'gi'
)
const HEADING_LEVELS: Record<string, number> = { '1.875': 1, '1.5': 2, '1.25': 3 }

/**
 * A page of Notion's HTML export as its markdown export has it: without the page's icon or the icons in its links
 * to pages, and with its toggle headings as headings. Home's 🏠 was a paragraph above `# Home`, a link read
 * `📄Fix bug`, and a toggle heading was a plain paragraph (decision 603). A callout's icon stays, as it says the
 * callout's kind.
 */
export function notionHtmlPage(html: string): string {
  return html
    .replace(HEADER_ICON, '')
    .replace(WHOLE_LINK, (link) => link.replace(ICON, ''))
    .replace(TOGGLE_HEADING, (_whole, size: string, words: string) => {
      const level = HEADING_LEVELS[size]
      return `<summary><h${level}>${words}</h${level}></summary>`
    })
}

/** A link in a property to one of the export's pages, as the `[[link]]` to where it went; null for any other. */
export type PageLink = (href: string, label: string) => string | null

/**
 * The properties table at the top of a page in Notion's HTML export, read as frontmatter lines as the markdown
 * export's `Name: value` lines are, and the page without it. It came in as a table in the note's body, so the two
 * exports gave two notes (decision 500). A checkbox reads Yes or No, as the markdown export writes it. A relation's
 * links to pages are `[[links]]` by `pageLink`, which Stone reads as a relation; they came in as the pages' names, with
 * no link and no backlink (third audit, import 11).
 */
export function notionHtmlProperties(html: string, pageLink: PageLink): { properties: string[]; html: string } {
  const table = PROPERTIES_TABLE.exec(html)
  if (!table) return { properties: [], html }
  const properties = [...table[1].matchAll(ROW)].flatMap(([, name, value]) => {
    const line = notionProperty(textOf(name), textOf(valueHtml(value, pageLink)))
    return line === null ? [] : [line]
  })
  return { properties, html: html.slice(0, table.index) + html.slice(table.index + table[0].length) }
}

/**
 * Whether a page of a Notion export has properties to read, by the paths of the export's pages and `.csv` tables,
 * with `/`. Only a database's pages have them: those in the folder its table is named for, `Tasks 123.csv` or
 * `Tasks 123_all.csv` beside `Tasks 123/`. A plain page opening "Goal: finish the report" lost that line from its
 * body to its frontmatter. A database's page exported on its own comes with no table, so the one page at the top of
 * an export is read as before (decision 501).
 */
export function readsProperties(page: string, pages: string[], tables: string[]): boolean {
  const folder = page.slice(0, Math.max(page.lastIndexOf('/'), 0)).toLowerCase()
  const named = new Set(tables.map((table) => table.toLowerCase().replace(/(?:_all)?\.csv$/, '')))
  if (folder && named.has(folder)) return true
  const depth = (relPath: string): number => relPath.split('/').length
  const top = Math.min(...pages.map(depth))
  return depth(page) === top && pages.filter((each) => depth(each) === top).length === 1
}

/** A page's properties as its frontmatter block, or nothing when it has none. */
export function notionFrontmatter(properties: string[]): string {
  return properties.length > 0 ? `---\n${properties.join('\n')}\n---\n\n` : ''
}

function valueHtml(cell: string, pageLink: PageLink): string {
  return cell
    .replace(LINK, (link: string, href: string, label: string) => {
      const linked = pageLink(decodeEntities(href), textOf(label))
      return linked === null ? link : escapeHtml(linked)
    })
    .replace(NEXT_VALUE, '$1, ')
    .replace(CHECKBOX, (_box, state: string) => (state === 'on' ? 'Yes' : 'No'))
    .replace(DATE_MARK, '$1')
}

function textOf(html: string): string {
  return decodeEntities(html.replace(/<[^>]*>/g, ''))
    .replace(/\s+/g, ' ')
    .trim()
}
