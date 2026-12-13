/**
 * A heading's link to its own place on the page, dropped with its mark or kept as its words. Documentation sites put
 * one in each heading, so a clip of Python's docs read `## Title[¶](https://…#title)` and one of MDN
 * `## [Title](https://…#title)` (decision 506). A link in a heading to anywhere else stays.
 */

import { decodeEntities } from './html-entities'

const HEADING_RE = /<h([1-6])\b([^>]*)>([\s\S]*?)<\/h\1\s*>/gi
const LINK_RE = /<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi
const TAG_RE = /<[a-z][^>]*>/gi
const PLACE_RE = /\s(?:id|name)\s*=\s*["']([^"']*)["']/gi
const SAME_PAGE_RE = /\shref\s*=\s*["']#([^"']*)["']/i
// Tags with nothing between them and the heading. Python's docs give the section a heading opens the heading's place,
// and older pages an empty anchor before it.
const JUST_BEFORE_RE = /(?:<\/?[a-z][^>]*>\s*)+$/i
// How far back to look for those tags: a page's whole length, looked through before each heading, would take long.
const LOOK_BACK = 2000

/** A place's name as a link's fragment or an `id` gives it, its entities and percent signs read. */
function placeName(written: string): string {
  const name = decodeEntities(written)
  try {
    return decodeURIComponent(name)
  } catch {
    return name
  }
}

/** The places named in the tags of `html`. */
function placesIn(html: string): Set<string> {
  const places = new Set<string>()
  for (const [tag] of html.matchAll(TAG_RE)) {
    for (const [, name] of tag.matchAll(PLACE_RE)) places.add(placeName(name))
  }
  return places
}

/** The words of a link's text, or nothing when it is only a mark: `¶`, `#`, an icon or an invisible space. */
const hasWords = (html: string): boolean => /[\p{L}\p{N}]/u.test(decodeEntities(html.replace(/<[^>]*>/g, '')))

/** The page with each heading's link to the heading's own place replaced by its words, or by nothing. */
export function withoutPermalinks(html: string): string {
  return html.replace(HEADING_RE, (heading: string, _level, _attributes, inner: string, at: number) => {
    const before = JUST_BEFORE_RE.exec(html.slice(Math.max(0, at - LOOK_BACK), at))?.[0] ?? ''
    const places = placesIn(before + heading)
    const ownLinks = inner.replace(LINK_RE, (link, attributes: string, text: string) => {
      const target = SAME_PAGE_RE.exec(attributes)?.[1]
      if (target === undefined || !places.has(placeName(target))) return link
      return hasWords(text) ? text : ''
    })
    const innerAt = heading.indexOf('>') + 1
    return heading.slice(0, innerAt) + ownLinks + heading.slice(innerAt + inner.length)
  })
}
