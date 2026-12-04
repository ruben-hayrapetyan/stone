/**
 * Pictures and tables in a program's output. A program sends one as an escape
 * sequence a terminal would swallow: iTerm2's inline image
 * (`ESC ] 1337 ; File = inline=1 : <base64> BEL`), which `imgcat` and many
 * plotting tools already speak, or Stone's own for HTML and SVG
 * (`ESC ] 5379 ; stone ; <type> ; <base64> BEL`). Either may end with ST
 * (`ESC \`) instead of BEL. Other terminal sequences of that family, such as a
 * window title or a hyperlink, are left out and their text kept.
 */

export type DisplayMime = 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp' | 'image/svg+xml' | 'text/html'

export interface DisplayItem {
  mime: DisplayMime
  /** Base64, without line breaks. */
  data: string
}

export type Piece = { text: string } | { display: DisplayItem } | { dropped: string }

/** About 10 MB once decoded; a sequence longer than this is left out rather than held in memory. */
export const MAX_DISPLAY_CHARS = 14_000_000

const ESC = '\u001b'
const BEL = '\u0007'
const STONE_TYPES = new Set<string>(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/svg+xml', 'text/html'])

/** What kind of image base64 holds, from the first bytes it encodes. */
function sniff(data: string): DisplayMime | null {
  if (data.startsWith('iVBORw0KGgo')) return 'image/png'
  if (data.startsWith('/9j/')) return 'image/jpeg'
  if (data.startsWith('R0lGOD')) return 'image/gif'
  if (data.startsWith('UklGR')) return 'image/webp'
  // `<svg` and `<?xml`, whichever way base64 lines them up.
  if (data.startsWith('PHN2Zy') || data.startsWith('PD94bW')) return 'image/svg+xml'
  return null
}

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/

/** What one finished sequence (between `ESC ]` and its end) comes to. */
function readSequence(body: string): Piece | null {
  const iterm = /^1337;File=([^:]*):([\s\S]*)$/.exec(body)
  const stone = /^5379;stone;([^;]*);([\s\S]*)$/.exec(body)
  if (!iterm && !stone) return null
  const data = (iterm ? iterm[2] : (stone as RegExpExecArray)[2]).replace(/\s+/g, '')
  if (iterm && !/(^|;)inline=1(;|$)/.test(iterm[1])) return null
  if (!BASE64.test(data)) return { dropped: 'Output that was not base64 was left out.' }
  if (iterm) {
    const mime = sniff(data)
    return mime ? { display: { mime, data } } : { dropped: 'An inline file of a kind Stone cannot show was left out.' }
  }
  const mime = (stone as RegExpExecArray)[1].trim().toLowerCase()
  if (!STONE_TYPES.has(mime)) return { dropped: `Output of type ${mime} cannot be shown, so it was left out.` }
  return { display: { mime: mime as DisplayMime, data } }
}

/**
 * Reads a stream chunk by chunk, holding back a sequence until it ends, so a
 * picture cut across chunks still arrives whole.
 */
export function displayParser(): { push: (chunk: string) => Piece[]; end: () => Piece[] } {
  let held = ''
  /** Set while the rest of an oversized sequence is being thrown away. */
  let skipping = false

  const push = (chunk: string): Piece[] => {
    const pieces: Piece[] = []
    let rest = held + chunk
    held = ''
    while (rest) {
      if (skipping) {
        const end = endOf(rest, 0)
        if (end === null) return pieces
        skipping = false
        rest = rest.slice(end.after)
        continue
      }
      const start = rest.indexOf(`${ESC}]`)
      const lone = start === -1 && rest.endsWith(ESC)
      if (start === -1 && !lone) {
        pieces.push({ text: rest })
        return pieces
      }
      const at = lone ? rest.length - 1 : start
      if (at > 0) pieces.push({ text: rest.slice(0, at) })
      rest = rest.slice(at)
      if (lone) {
        held = rest
        return pieces
      }
      const end = endOf(rest, 2)
      if (end === null) {
        if (rest.length > MAX_DISPLAY_CHARS) {
          pieces.push({ dropped: 'An image or table over 10 MB was left out.' })
          skipping = true
          rest = ''
          continue
        }
        held = rest
        return pieces
      }
      const piece = readSequence(rest.slice(2, end.at))
      if (piece) pieces.push(piece)
      rest = rest.slice(end.after)
    }
    return pieces
  }

  const end = (): Piece[] => {
    const rest = held
    held = ''
    skipping = false
    return rest ? [{ text: rest }] : []
  }

  return { push, end }
}

/** Where a sequence's BEL or ST is, searching from `from`. */
function endOf(text: string, from: number): { at: number; after: number } | null {
  const bel = text.indexOf(BEL, from)
  const st = text.indexOf(`${ESC}\\`, from)
  if (bel === -1 && st === -1) return null
  if (st === -1 || (bel !== -1 && bel < st)) return { at: bel, after: bel + 1 }
  return { at: st, after: st + 2 }
}
