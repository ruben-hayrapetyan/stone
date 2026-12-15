import {
  noteProblems,
  problemLookup,
  type Anchored,
  type NoteProblems,
  type Problem,
  type ProblemLookup
} from '@shared/problems'

/** A note as its problems are found: what links to it are checked against, and its frontmatter's error. */
export interface CheckedNote extends Anchored {
  frontmatterError?: { message: string; line: number } | null
}

/** A note's problems, with the text they were found in and each question its check asked of the vault. */
interface Checked {
  text: string
  problems: Problem[]
  asked: Set<string>
}

/**
 * What a check can ask, each of a name: whether a note answers to it, that note's headings, its block ids, whether a
 * saved view has the name, and whether a path is a note. A plain link asks only the first, so a heading changed in a
 * note that thousands of lines link to leaves those lines' notes as they were.
 */
type Kind = 'note' | 'headings' | 'blocks' | 'view' | 'isNote'

const question = (kind: Kind, name: string): string => `${kind}\n${name}`

/**
 * Every note's problems, kept until its text changes or the vault answers one of its check's questions differently.
 * Finding them all after each save read every note's text, 280 ms of the main process in 5,000 notes, and a save that
 * changed a heading changed nothing for the notes that do not link to it (decision 657). A note's frontmatter error
 * comes from its text.
 */
export class ProblemsCache {
  private lookup: ProblemLookup | null = null
  /** The notes the lookup was made from, or ones with the same anchors, kept so the next check is by identity. */
  private anchors: ReadonlyMap<string, CheckedNote> = new Map()
  private views = ''
  private readonly found = new Map<string, Checked>()

  problems(
    notes: ReadonlyMap<string, CheckedNote>,
    contents: ReadonlyMap<string, string>,
    savedViews: string[]
  ): NoteProblems[] {
    const lookup = this.lookupFor(notes, savedViews)
    const listed: NoteProblems[] = []
    for (const [relPath, text] of contents) {
      let kept = this.found.get(relPath)
      if (kept?.text !== text) {
        kept = checked(text, lookup, notes.get(relPath)?.frontmatterError ?? null, relPath)
        this.found.set(relPath, kept)
      }
      if (kept.problems.length > 0) listed.push({ relPath, problems: kept.problems })
    }
    return listed.sort((a, b) => a.relPath.localeCompare(b.relPath))
  }

  /** The lookup for the vault as it is, having dropped each note whose questions it now answers differently. */
  private lookupFor(notes: ReadonlyMap<string, CheckedNote>, savedViews: string[]): ProblemLookup {
    const views = JSON.stringify(savedViews)
    const same = views === this.views && sameAnchors(this.anchors, notes)
    this.anchors = new Map(notes)
    if (this.lookup && same) return this.lookup
    const before = this.lookup
    const now = problemLookup(notes.values(), savedViews)
    this.lookup = now
    this.views = views
    if (before === null) return now
    const moved = new Map<string, boolean>()
    const answersMoved = (asked: string): boolean => {
      let differs = moved.get(asked)
      if (differs === undefined) {
        differs = answer(before, asked) !== answer(now, asked)
        moved.set(asked, differs)
      }
      return differs
    }
    for (const [relPath, kept] of this.found) if ([...kept.asked].some(answersMoved)) this.found.delete(relPath)
    return now
  }
}

function checked(
  text: string,
  lookup: ProblemLookup,
  frontmatterError: CheckedNote['frontmatterError'],
  relPath: string
): Checked {
  const asked = new Set<string>()
  const recording: ProblemLookup = {
    note: (name) => {
      asked.add(question('note', name))
      const found = lookup.note(name)
      if (found === null) return null
      return {
        get headings() {
          asked.add(question('headings', name))
          return found.headings
        },
        get blocks() {
          asked.add(question('blocks', name))
          return found.blocks
        }
      }
    },
    view: (name) => {
      asked.add(question('view', name))
      return lookup.view(name)
    },
    isNote: (name) => {
      asked.add(question('isNote', name))
      return lookup.isNote(name)
    }
  }
  return { text, problems: noteProblems(text, recording, frontmatterError ?? null, relPath), asked }
}

function answer(lookup: ProblemLookup, asked: string): string {
  const split = asked.indexOf('\n')
  const kind = asked.slice(0, split) as Kind
  const name = asked.slice(split + 1)
  if (kind === 'note') return String(lookup.note(name) !== null)
  // Asked only of a note that was found; one gone since has already answered `note` differently.
  if (kind === 'headings' || kind === 'blocks') return JSON.stringify(lookup.note(name)?.[kind])
  return String(lookup[kind](name))
}

function sameAnchors(before: ReadonlyMap<string, CheckedNote>, now: ReadonlyMap<string, CheckedNote>): boolean {
  if (before.size !== now.size) return false
  for (const [relPath, note] of now) {
    const was = before.get(relPath)
    if (was !== note && (was === undefined || anchorsOf(was) !== anchorsOf(note))) return false
  }
  return true
}

/** What a link to the note is checked against, as one string. */
function anchorsOf(note: CheckedNote): string {
  return JSON.stringify([note.title, note.aliases, note.headings.map((h) => h.text), note.blocks.map((b) => b.id)])
}
