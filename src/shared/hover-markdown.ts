/**
 * What a language server's hover says, read from the Markdown it is written in (PROGRESS.md decision 156), so the
 * tooltip shows a heading, a rule and a code block rather than `###`, `---` and a fence. Read into plain parts
 * the tooltip builds as text: a server's Markdown is never made into HTML, so a link or a picture in it can do
 * nothing; a link shows as its words.
 */

import { closesFence, fenceBodyLines, fenceOpening } from './fences'
import { headingText } from './sections'

export interface HoverPart {
  text: string
  code?: boolean
  strong?: boolean
}

export type HoverBlock =
  | { kind: 'heading'; parts: HoverPart[] }
  | { kind: 'text'; parts: HoverPart[] }
  | { kind: 'code'; lang: string; text: string }
  | { kind: 'rule' }

const RULE = /^\s*([-*_])(\s*\1){2,}\s*$/
const HEADING = /^ {0,3}#{1,6}\s+(.*)$/

/** Plain text with Markdown's escapes, bold and links undone. */
function words(text: string): HoverPart[] {
  const plain = text.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\\([\\`*_{}[\]()#+\-.!|>~])/g, '$1')
  return plain
    .split(/\*\*(.+?)\*\*/)
    .flatMap((piece, i) => (!piece ? [] : i % 2 === 1 ? [{ text: piece, strong: true }] : [{ text: piece }]))
}

/** A line of text with its code spans apart; nothing inside a code span is read as Markdown. */
function inline(text: string): HoverPart[] {
  return text.split(/`([^`]+)`/).flatMap((piece, i) => (i % 2 === 1 ? [{ text: piece, code: true }] : words(piece)))
}

export function hoverBlocks(markdown: string): HoverBlock[] {
  const blocks: HoverBlock[] = []
  const lines = markdown.split('\n')
  let paragraph: string[] = []
  const endParagraph = (): void => {
    if (paragraph.length > 0) blocks.push({ kind: 'text', parts: inline(paragraph.join('\n')) })
    paragraph = []
  }

  for (let n = 0; n < lines.length; n++) {
    const line = lines[n]
    const fence = fenceOpening(line)
    if (fence) {
      endParagraph()
      const body: string[] = []
      for (n++; n < lines.length && !closesFence(lines[n], fence); n++) body.push(lines[n])
      const text = fenceBodyLines(line, body).join('\n')
      blocks.push({ kind: 'code', lang: fence.info.split(/\s/)[0], text })
      continue
    }
    if (!line.trim()) endParagraph()
    else if (RULE.test(line)) {
      endParagraph()
      blocks.push({ kind: 'rule' })
    } else if (HEADING.test(line)) {
      endParagraph()
      blocks.push({ kind: 'heading', parts: inline(headingText(HEADING.exec(line)![1])) })
    } else paragraph.push(line)
  }
  endParagraph()
  return blocks
}
