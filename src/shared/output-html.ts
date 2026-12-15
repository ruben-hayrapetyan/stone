import type { DisplayItem } from './display-protocol'
import { fenceInfo } from './code-langs'
import { escapeHtml } from './escape-html'

/**
 * The output a block showed, as an export carries it under the block, as Jupyter's exports do: a note's results had
 * been in no export, so a notebook could not be shared from Stone with them (decision 663).
 */

/** A piece of a block's output: `in` is what was typed to the program, `display` a picture or table it sent. */
export interface OutputChunk {
  stream: 'out' | 'err' | 'in' | 'display'
  text: string
  display?: DisplayItem
}

/** The output shown under one block, with the block's language and code to find it by. */
export interface BlockOutput {
  lang: string
  code: string
  chunks: OutputChunk[]
}

/** A frame inherits nothing from the page, so its table and text are set here, in the export's colours. */
const FRAME_STYLE =
  '<style>body { margin: 0; color: #37352f;' +
  ' font: 13px/1.45 -apple-system, "Segoe UI", Helvetica, Arial, sans-serif; }' +
  ' table { border-collapse: collapse; font-variant-numeric: tabular-nums; }' +
  ' th, td { padding: 3px 10px; border-bottom: 1px solid #e6e4df; text-align: right; } th { font-weight: 600; }</style>'

function decoded(base64: string): string {
  return new TextDecoder().decode(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)))
}

/** HTML in a frame that runs no script, as the editor shows it (decision 97); a picture as an image. */
function displayHtml(item: DisplayItem): string {
  if (item.mime === 'text/html') {
    const page = `<!doctype html><meta charset="utf-8">${FRAME_STYLE}${decoded(item.data)}`
    const frame = 'class="md-output__html" sandbox="allow-same-origin" title="HTML the block sent"'
    return `<iframe ${frame} srcdoc="${escapeHtml(page)}"></iframe>`
  }
  const source = `data:${escapeHtml(item.mime)};base64,${escapeHtml(item.data)}`
  return `<img class="md-output__picture" alt="A picture the block drew" src="${source}">`
}

/** A block's output: its text in one run, errors marked, and each picture or table where it came. */
export function outputHtml(chunks: readonly OutputChunk[]): string {
  const parts: string[] = []
  let text = ''
  const endText = (): void => {
    if (text) parts.push(`<pre class="md-output__text">${text}</pre>`)
    text = ''
  }
  for (const chunk of chunks) {
    if (chunk.display) {
      endText()
      parts.push(displayHtml(chunk.display))
    } else if (chunk.text) {
      const escaped = escapeHtml(chunk.text)
      text += chunk.stream === 'err' ? `<span class="md-output__err">${escaped}</span>` : escaped
    }
  }
  endText()
  return parts.length === 0 ? '' : `<div class="md-output">${parts.join('')}</div>`
}

/** Code as both sides read it: the export turns tabs into spaces, and trailing blanks say nothing. */
const codeKey = (code: string): string =>
  code
    .replace(/\t/g, '    ')
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .trimEnd()

/**
 * Each output, to be given to the first block of its language and code: blocks are matched by what they hold, not
 * by their place, so a block an export reads that the editor ran none of takes nothing.
 */
export function outputsMatched(outputs: readonly BlockOutput[]): { take: (lang: string, code: string) => string } {
  const left = outputs.map((output) => ({ ...output, lang: fenceInfo(output.lang).name, code: codeKey(output.code) }))
  return {
    take(lang, code) {
      const key = codeKey(code)
      const at = left.findIndex((output) => output.lang === lang && output.code === key)
      return at === -1 ? '' : outputHtml(left.splice(at, 1)[0].chunks)
    }
  }
}
