/**
 * What a board's toolbar puts on it besides a note (decision 610, the third audit's canvas-views 24): a picture, a PDF
 * or another board, which a card shows, and a web page from an address typed. "Note card" offered notes alone, so
 * none of these could be added from the toolbar.
 */
import { embedKind } from './attachments'

/** A picture, a PDF or a board, the files a card shows (decision 316). */
export function isCardFile(name: string): boolean {
  const kind = embedKind(name)
  return kind === 'image' || kind === 'pdf' || /\.canvas$/i.test(name)
}

const WEB_ADDRESS_RE = /^https?:\/\/\S+$/i
// A name with a dot, an optional port and a path: what a site typed without its scheme looks like. A scheme of
// another kind, `mailto:` or `javascript:`, has its colon before any dot, so it never matches.
const BARE_SITE_RE = /^[^\s/:]+\.[^\s/:]+(:\d+)?(\/\S*)?$/

/** The web address a card opens for what was typed, made secure when no scheme was given, or null for none. */
export function webAddress(typed: string): string | null {
  const address = typed.trim()
  if (WEB_ADDRESS_RE.test(address)) return address
  return BARE_SITE_RE.test(address) ? `https://${address}` : null
}
