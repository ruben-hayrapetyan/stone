import type { DisplayItem } from '@shared/display-protocol'

/**
 * A picture or table a block sent, drawn in its output. Pictures are plain
 * images. HTML goes in a frame: built from `srcdoc`, it keeps the page's own
 * content security policy, so it cannot run scripts or load anything from the
 * network, and with no scripts it is safe to let Stone read the frame's height
 * so it sits in the output at its own size.
 */

/** Frames taller than this scroll inside, so one long table does not push the note away. */
const MAX_FRAME_HEIGHT = 600

function decodeText(data: string): string {
  const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
  return new TextDecoder().decode(bytes)
}

/** The frame's text and table colours follow the note's, which a frame does not inherit. */
function frameStyle(): string {
  const page = getComputedStyle(document.body)
  return `<style>
html { color-scheme: light dark; }
body { margin: 0; color: ${page.color}; font: 13px/1.45 ${page.fontFamily}; }
table { border-collapse: collapse; font-variant-numeric: tabular-nums; }
th, td { padding: 3px 10px; border-bottom: 1px solid color-mix(in srgb, currentColor 18%, transparent); text-align: right; }
th { font-weight: 600; }
</style>`
}

export function displayElement(item: DisplayItem): HTMLElement {
  if (item.mime !== 'text/html') {
    const image = document.createElement('img')
    image.className = 'cm-run__figure'
    image.dataset.display = 'yes'
    image.alt = 'A picture the block drew'
    image.src = `data:${item.mime};base64,${item.data}`
    return image
  }
  const frame = document.createElement('iframe')
  frame.className = 'cm-run__html'
  frame.dataset.display = 'yes'
  frame.title = 'HTML the block sent'
  frame.setAttribute('sandbox', 'allow-same-origin')
  frame.srcdoc = `<!doctype html><meta charset="utf-8">${frameStyle()}${decodeText(item.data)}`
  frame.addEventListener('load', () => {
    const height = frame.contentDocument?.documentElement.scrollHeight ?? 0
    frame.style.height = `${Math.min(Math.max(height, 24), MAX_FRAME_HEIGHT)}px`
  })
  return frame
}

/**
 * What Copy takes from a block's output: its text, and each table or page it showed as the text the page draws, a
 * table's cells apart by tabs and its rows by lines, as a spreadsheet pastes them. Copy was offered for text alone, so
 * a block that only showed a DataFrame had none (decision 688). `drawn` is the output's elements, one for each chunk.
 */
export function copiedOutput(chunks: { text: string; display?: DisplayItem }[], drawn: HTMLCollection): string {
  return chunks
    .map((chunk, i) => {
      if (chunk.display?.mime !== 'text/html') return chunk.text
      const frame = drawn[i]
      return frame instanceof HTMLIFrameElement ? (frame.contentDocument?.body.innerText.trimEnd() ?? '') : ''
    })
    .join('')
}

/** Whether Copy has anything to take. */
export function hasCopyable(chunks: { text: string; display?: DisplayItem }[]): boolean {
  return chunks.some((chunk) => chunk.text || chunk.display?.mime === 'text/html')
}
