import { nameKey } from '@shared/link-index'

/**
 * An Evernote note's links to the export's other notes. Evernote writes one as `evernote:///view/...`, or from its
 * web app as `https://www.evernote.com/shard/s1/nl/...`, an address that leads nowhere outside Evernote, and the
 * import kept it so (decision 350). An export does not carry a note's own address, so the link's text, the linked
 * note's title, is what finds it, as Obsidian's importer finds it.
 */

const NOTE_LINK_RE =
  /\[([^\]\n]+)\]\((?:evernote:\/\/\/view\/|https:\/\/www\.evernote\.com\/shard\/s\d+\/nl\/)[^)\s]*\)/g

/** The note's links to other notes, each by path to the note of its text's title; any other link stays. */
export function evernoteNoteLinks(markdown: string, notes: ReadonlyMap<string, string>): string {
  return markdown.replace(NOTE_LINK_RE, (whole: string, text: string) => {
    const put = notes.get(nameKey(text))
    return put === undefined ? whole : `[[${put}|${text}]]`
  })
}

/**
 * Where each note of the export goes, by its title as the link index keys a name: the destination, and `names`, the
 * name each note is written under, its title's unless that is taken (decision 417). The first note of a title keeps
 * it, as the import writes it first.
 */
export function notePlacesByTitle(titles: string[], names: string[], destination: string): Map<string, string> {
  const folders = destination.split('/').filter(Boolean)
  const places = new Map<string, string>()
  titles.forEach((title, index) => {
    const key = nameKey(title)
    if (!places.has(key)) places.set(key, [...folders, names[index]].join('/'))
  })
  return places
}
