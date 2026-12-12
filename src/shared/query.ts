/**
 * The `stone` fenced block: a query written inside a note.
 *
 * ```stone
 * from: Projects
 * where: status is active
 * sort: due asc
 * as: board
 * group: status
 * ```
 *
 * or, naming something already saved:
 *
 * ```stone
 * view: Active projects
 * ```
 *
 * The syntax is `key: value` lines rather than anything cleverer, for three
 * reasons: it is the same shape as the frontmatter directly above it, it stays
 * readable when the vault is opened in another editor that will render this
 * block as plain code, and a typo produces a wrong line rather than a parse
 * error swallowing the whole query.
 *
 * A block is a *lens*, never a mutation. Nothing here can write.
 */

import type { SavedView, ViewFilter, ViewKind, ViewSort } from './types'

export interface ParsedQuery {
  /** Set when the block referenced a saved view by name or id. */
  viewRef: string | null
  /** The inline query, when one was written. */
  view: SavedView | null
  limit: number | null
  /** Problems worth showing the reader, rather than failing silently. */
  warnings: string[]
}

const KINDS: ViewKind[] = ['table', 'board', 'gallery', 'timeline', 'list']

const OPS: { text: string; op: ViewFilter['op'] }[] = [
  // Longest first: where two start at one place, "is not empty" has to win against "is not" and "is".
  { text: 'not contains', op: 'not-contains' },
  { text: 'does not contain', op: 'not-contains' },
  { text: 'is not empty', op: 'not-empty' },
  { text: 'is not', op: 'is-not' },
  { text: 'is empty', op: 'empty' },
  { text: 'contains', op: 'contains' },
  { text: 'before', op: 'before' },
  { text: 'after', op: 'after' },
  { text: 'is', op: 'is' }
]

/**
 * `status is active` → a filter, read at the first operator in the condition and only as a whole word. Taking
 * whichever operator came first in the list, anywhere and inside longer words, read `type is note` as "is not e"
 * and `status is after school` as a property "status is" (decision 226). Returns null when no operator is present.
 */
function parseFilter(text: string): ViewFilter | null {
  const trimmed = text.trim()
  const lower = trimmed.toLowerCase()
  let first: { at: number; word: string; op: ViewFilter['op'] } | null = null
  for (const { text: word, op } of OPS) {
    const at = lower.search(new RegExp(` ${word}(?=\\s|$)`))
    if (at !== -1 && (!first || at < first.at)) first = { at, word, op }
  }
  if (!first) return null
  // The condition is trimmed and an operator follows a space, so the property is never empty.
  return {
    property: trimmed.slice(0, first.at).trim(),
    op: first.op,
    value: trimmed.slice(first.at + first.word.length + 1).trim()
  }
}

const DIRECTIONS = new Map<string, ViewSort['direction']>([
  ['asc', 'asc'],
  ['ascending', 'asc'],
  ['desc', 'desc'],
  ['descending', 'desc']
])

/**
 * `due asc` → a sort, ascending unless the last word says otherwise. The words before it name the property, which
 * may hold spaces: `due date desc` had sorted by `due` (decision 226).
 */
function parseSort(text: string): ViewSort | null {
  const words = text.trim().split(/\s+/)
  const direction = DIRECTIONS.get(words[words.length - 1].toLowerCase())
  const property = (direction ? words.slice(0, -1) : words).join(' ')
  if (!property) return null
  return { property, direction: direction ?? 'asc' }
}

export function parseQuery(source: string): ParsedQuery {
  const warnings: string[] = []
  let viewRef: string | null = null
  let limit: number | null = null

  const view: SavedView = {
    id: 'embedded',
    name: 'Embedded query',
    icon: '',
    kind: 'list',
    source: 'notes',
    folder: '',
    filters: [],
    sorts: [],
    groupBy: null,
    columns: ['title']
  }

  let sawInline = false

  for (const raw of source.split('\n')) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue

    const colon = line.indexOf(':')
    if (colon === -1) {
      warnings.push(`Ignored "${line}" — every line is written as \`key: value\`.`)
      continue
    }

    const key = line.slice(0, colon).trim().toLowerCase()
    const value = line.slice(colon + 1).trim()

    switch (key) {
      case 'view':
        viewRef = value
        break

      case 'from':
      case 'folder':
        // A folder matches the notes under it by path, so `Projects/` had matched none (decision 226).
        view.folder = value.replace(/^\/+|\/+$/g, '')
        sawInline = true
        break

      case 'source':
      case 'rows':
        view.source = value.toLowerCase() === 'tasks' ? 'tasks' : 'notes'
        sawInline = true
        break

      case 'as':
      case 'kind': {
        const kind = value.toLowerCase() as ViewKind
        if (KINDS.includes(kind)) view.kind = kind
        else warnings.push(`"${value}" is not a shape. Try: ${KINDS.join(', ')}.`)
        sawInline = true
        break
      }

      case 'where':
      case 'filter': {
        const filter = parseFilter(value)
        if (filter) view.filters.push(filter)
        else warnings.push(`Could not read the condition "${value}".`)
        sawInline = true
        break
      }

      case 'sort': {
        const sort = parseSort(value)
        if (sort) view.sorts.push(sort)
        sawInline = true
        break
      }

      case 'group':
      case 'groupby':
        view.groupBy = value || null
        sawInline = true
        break

      case 'columns':
        view.columns = value.split(',').map((c) => c.trim()).filter(Boolean)
        sawInline = true
        break

      case 'limit': {
        const n = Number(value)
        if (Number.isFinite(n) && n > 0) limit = Math.floor(n)
        else warnings.push(`"${value}" is not a row count.`)
        break
      }

      default:
        warnings.push(`Ignored unknown setting "${key}".`)
    }
  }

  // A block naming a saved view and *also* redefining it is ambiguous, and
  // silently picking one would make the other look broken.
  if (viewRef && sawInline) {
    warnings.push('This block names a saved view and describes one too — the saved view wins.')
  }

  return { viewRef, view: sawInline && !viewRef ? view : null, limit, warnings }
}
