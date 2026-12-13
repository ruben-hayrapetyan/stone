/**
 * A film a page sets from a video host, in an `<iframe>`, written as a `<video>` of the film's own page, which comes
 * in as its address (decision 374). A clip dropped it with the page's other iframes, most of them adverts, so a
 * clipped talk kept its words and lost the film without a trace (decision 504). Other iframes are left to be dropped.
 */

import { decodeEntities } from './html-entities'

const FRAME_RE = /<iframe\b([^>]*?)(?:\/>|>[\s\S]*?<\/iframe\s*>)/gi

/** The film's own page from its player's address, or null when the address is no film of the host's. */
type FilmPage = (player: URL) => string | null

const filmOf =
  (path: RegExp, page: (found: string[], player: URL) => string): FilmPage =>
  (player) => {
    const found = path.exec(player.pathname)
    return found && page(found, player)
  }

function youTube(player: URL): string | null {
  const id = /^\/embed\/([\w-]+)$/.exec(player.pathname)?.[1]
  if (!id) return null
  const list = player.searchParams.get('list')
  if (id === 'videoseries') return list && `https://www.youtube.com/playlist?list=${encodeURIComponent(list)}`
  const start = player.searchParams.get('start') ?? ''
  return `https://www.youtube.com/watch?v=${id}${/^\d+$/.test(start) ? `&t=${start}` : ''}`
}

const HOSTS: Record<string, FilmPage> = {
  'youtube.com': youTube,
  'youtube-nocookie.com': youTube,
  // An unlisted film's page needs the key its player is given.
  'player.vimeo.com': filmOf(/^\/video\/(\d+)\/?$/, ([, id], player) => {
    const key = player.searchParams.get('h')
    return `https://vimeo.com/${id}${key ? `/${encodeURIComponent(key)}` : ''}`
  }),
  'dailymotion.com': filmOf(/^\/embed\/video\/(\w+)$/, ([, id]) => `https://www.dailymotion.com/video/${id}`),
  'loom.com': filmOf(/^\/embed\/(\w+)$/, ([, id]) => `https://www.loom.com/share/${id}`),
  'embed.ted.com': filmOf(/^\/talks\/(?:lang\/[\w-]+\/)?([\w-]+)$/, ([, talk]) => `https://www.ted.com/talks/${talk}`)
}

/** The film's own page for a player's address, from a host Stone knows; null for any other frame. */
function filmPage(address: string): string | null {
  let player: URL
  try {
    player = new URL(address.startsWith('//') ? `https:${address}` : address)
  } catch {
    return null
  }
  return HOSTS[player.hostname.replace(/^www\./, '')]?.(player) ?? null
}

const attribute = (attributes: string, name: string): string =>
  decodeEntities(new RegExp(String.raw`(?:^|\s)${name}\s*=\s*["']([^"']*)["']`, 'i').exec(attributes)?.[1] ?? '')

/** The page with each film from a known host's player written as a `<video>` of its own page. */
export function videoFrames(html: string): string {
  return html.replace(FRAME_RE, (frame, attributes: string) => {
    // A page that loads its frames late keeps the player's address aside, its `src` showing a placeholder.
    const page = filmPage(attribute(attributes, 'data-src').trim()) ?? filmPage(attribute(attributes, 'src').trim())
    return page ? `<video src="${page.replace(/&/g, '&amp;')}"></video>` : frame
  })
}
