/**
 * The notes of an Evernote export. A notebook exported with its attachments is often larger than the longest string
 * Node can make, about 512 MB, and the importer read the whole export as one, so its import failed (decision 408).
 * Each note is found in the file's bytes as they are read, and only one note at a time is made a string.
 */
import { decodeEntities } from './html-entities'
import { enexResources, type EnexResource } from './enex-media'
import { enexTasks, type EnexTask } from './enex-tasks'
import { flowList, yamlScalar } from '@shared/frontmatter'
import { toISODate } from '@shared/nl-date'

export interface EnexNote {
  title: string
  /** The note's ENML, its HTML, converted once its resources are in the vault. */
  content: string
  resources: EnexResource[]
  created: string | null
  /** The page a web clip came from (decision 503). */
  source: string | null
  tags: string[]
  /** Evernote 10's tasks, kept beside the content (decision 363). */
  tasks: EnexTask[]
}

const NOTE_OPEN = Buffer.from('<note>')
const NOTE_CLOSE = Buffer.from('</note>')

/**
 * The inside of each `<note>` in an export read as `chunks`, as text. A tag's bytes can't be part of a character's,
 * so a note is found in the bytes themselves, and a character two chunks divide is whole again in its note's text.
 * A note the export's end cuts off is left out.
 */
export async function* enexNoteBlocks(chunks: AsyncIterable<Buffer>): AsyncGenerator<string> {
  let note: Buffer[] | null = null
  // Held back from the last chunk: the start of a tag the next one finishes.
  let held = Buffer.alloc(0)
  for await (const chunk of chunks) {
    let bytes = Buffer.concat([held, chunk])
    for (;;) {
      if (note === null) {
        const open = bytes.indexOf(NOTE_OPEN)
        if (open < 0) {
          held = bytes.subarray(Math.max(0, bytes.length - NOTE_OPEN.length + 1))
          break
        }
        note = []
        bytes = bytes.subarray(open + NOTE_OPEN.length)
      } else {
        const close = bytes.indexOf(NOTE_CLOSE)
        if (close < 0) {
          const kept = Math.max(0, bytes.length - NOTE_CLOSE.length + 1)
          note.push(bytes.subarray(0, kept))
          held = bytes.subarray(kept)
          break
        }
        note.push(bytes.subarray(0, close))
        yield Buffer.concat(note).toString('utf8')
        note = null
        bytes = bytes.subarray(close + NOTE_CLOSE.length)
      }
    }
  }
}

/** The note's own fields, read past its content and its tasks: a note with no date took its first task's. */
function ownFields(block: string): string {
  return block.replace(/<content>[\s\S]*?<\/content>/, '').replace(/<task>[\s\S]*?<\/task>/g, '')
}

function titleOf(own: string): string {
  return decodeEntities(/<title>([\s\S]*?)<\/title>/.exec(own)?.[1]?.trim() ?? 'Untitled')
}

/** The title of the note whose inside is `block`. */
export function enexTitle(block: string): string {
  return titleOf(ownFields(block))
}

/**
 * The day on the local clock of a moment Evernote writes in UTC, `20240102T013000Z`. The UTC day put a note written
 * on an evening in New York on the next day (decision 418).
 */
function localDay(stamp: string): string | null {
  const parts = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})/.exec(stamp)?.slice(1).map(Number)
  if (!parts) return null
  const [year, month, day, hours, minutes, seconds] = parts
  return toISODate(new Date(Date.UTC(year, month - 1, day, hours, minutes, seconds)))
}

/** The note whose inside is `block`. */
export function enexNote(block: string): EnexNote {
  const own = ownFields(block)
  const content = /<content>([\s\S]*?)<\/content>/.exec(block)?.[1] ?? ''
  const created = localDay(/<created>([^<]*)<\/created>/.exec(own)?.[1] ?? '')
  const tags = [...own.matchAll(/<tag>([\s\S]*?)<\/tag>/g)].map((tag) => tag[1].trim())
  // An attachment has a source of its own, in its resource's attributes.
  const attributes = /<note-attributes>([\s\S]*?)<\/note-attributes>/.exec(own)?.[1] ?? ''
  const source = decodeEntities(/<source-url>([^<]*)<\/source-url>/.exec(attributes)?.[1] ?? '').trim()
  return {
    title: titleOf(own),
    content: content.replace(/^\s*<!\[CDATA\[/, '').replace(/\]\]>\s*$/, ''),
    resources: enexResources(block),
    tasks: enexTasks(block),
    created,
    source: source || null,
    tags: tags.map((tag) => decodeEntities(tag).replace(/\s+/g, '-'))
  }
}

/**
 * A note's frontmatter, in the order Stone's clipper writes a clip's: its day, the page it came from, its tags.
 * Evernote's web clips lost the page (decision 503).
 */
export function enexFrontmatter(note: Pick<EnexNote, 'created' | 'source' | 'tags'>): string {
  const lines = [
    ...(note.created ? [`date: ${note.created}`] : []),
    ...(note.source ? [`source: ${yamlScalar(note.source)}`] : []),
    ...(note.tags.length > 0 ? [`tags: ${flowList(note.tags)}`] : [])
  ]
  return lines.length > 0 ? `---\n${lines.join('\n')}\n---\n\n` : ''
}
