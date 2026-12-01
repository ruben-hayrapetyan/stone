/**
 * What the command palette lists, in order, for what has been typed.
 *
 * Enter runs the first row. Commands that act on the query, like "Create note
 * "<query>"", repeat the query in their label, so they used to match every
 * query and sit on top: typing "split" and pressing Enter created split.md,
 * and typing an existing note's name created a duplicate of it. They now come
 * last, so Enter opens or runs the best real match and creates only when
 * nothing else matches.
 *
 * Notes match by file name, as the tree shows them, not by their first
 * heading: a note renamed in the tree has to be found by its new name.
 */
import { noteFileName, treeLabel } from './tree-label'

export type PaletteSection = 'Best match' | 'Commands' | 'Documents' | 'Matching notes' | 'Recent notes' | 'Create'

export type PaletteRow<C, D, N> =
  | { kind: 'command'; command: C; section: PaletteSection }
  | { kind: 'doc'; doc: D; section: PaletteSection }
  | { kind: 'note'; note: N; section: PaletteSection }

export interface PaletteInput<C, D, N> {
  query: string
  /** In the order they are declared. */
  commands: C[]
  documents: D[]
  /** Every note in the vault, matched by name without waiting for search. */
  notes: N[]
  /** Full-text search results for the query, best first. */
  hits: N[]
}

interface Command { label: string; usesQuery?: boolean }
interface Document { name: string }
interface Note { relPath: string }

const LIMITS = { commands: 6, documents: 5, notes: 30, idleCommands: 5, recentNotes: 8 }

/**
 * How well a label matches a query, higher is better, or null when some word
 * of the query is missing: 4 exact, 3 prefix, 2 at a word start, 1 anywhere,
 * 0 for the words found apart.
 */
export function matchScore(text: string, query: string): number | null {
  const label = text.toLowerCase()
  const q = query.trim().toLowerCase()
  if (!q.split(/\s+/).every((word) => label.includes(word))) return null
  if (label === q) return 4
  if (label.startsWith(q)) return 3
  if (label.includes(` ${q}`)) return 2
  return label.includes(q) ? 1 : 0
}

/** How well a note's name matches: its file name, or for a daily note the date the tree shows, whichever fits better. */
export function noteMatchScore(relPath: string, query: string): number | null {
  const scores = [matchScore(noteFileName(relPath), query), matchScore(treeLabel(relPath), query)]
  const found = scores.filter((score): score is number => score !== null)
  return found.length === 0 ? null : Math.max(...found)
}

/** The items that match, best first; ties keep their given order. */
function bestMatches<T>(items: T[], scoreOf: (item: T, query: string) => number | null, query: string, limit: number): T[] {
  return items
    .flatMap((item) => {
      const score = scoreOf(item, query)
      return score === null ? [] : [{ item, score }]
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ item }) => item)
}

export function rankPalette<C extends Command, D extends Document, N extends Note>(input: PaletteInput<C, D, N>): PaletteRow<C, D, N>[] {
  const query = input.query.trim()
  const command = (section: PaletteSection) => (c: C): PaletteRow<C, D, N> => ({ kind: 'command', command: c, section })
  const note = (section: PaletteSection) => (n: N): PaletteRow<C, D, N> => ({ kind: 'note', note: n, section })

  if (!query) {
    return [
      ...input.commands.slice(0, LIMITS.idleCommands).map(command('Commands')),
      ...input.notes.slice(0, LIMITS.recentNotes).map(note('Recent notes'))
    ]
  }

  const named = bestMatches(input.notes, (n, q) => noteMatchScore(n.relPath, q), query, LIMITS.notes)
  const exact = named.filter((n) => noteMatchScore(n.relPath, query) === 4)
  const seen = new Set(exact.map((n) => n.relPath))
  const others = [...named, ...input.hits].filter((n) => !seen.has(n.relPath) && seen.add(n.relPath))

  return [
    ...exact.map(note('Best match')),
    ...bestMatches(input.commands.filter((c) => !c.usesQuery), (c, q) => matchScore(c.label, q), query, LIMITS.commands).map(command('Commands')),
    ...bestMatches(input.documents, (d, q) => matchScore(d.name, q), query, LIMITS.documents).map((doc): PaletteRow<C, D, N> => ({ kind: 'doc', doc, section: 'Documents' })),
    ...others.slice(0, Math.max(0, LIMITS.notes - exact.length)).map(note('Matching notes')),
    ...input.commands.filter((c) => c.usesQuery).map(command('Create'))
  ]
}
