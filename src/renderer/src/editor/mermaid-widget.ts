import { WidgetType } from '@codemirror/view'
import { isDarkTheme } from '@shared/themes'
import { drawMermaid } from '../lib/mermaid-draw'
import { blockShell } from './block-shell'
import { manualButton } from './manual-button'

/**
 * Mermaid diagrams.
 *
 * Mermaid is several megabytes, so it is imported on first use rather than
 * bundled into the main renderer chunk — a vault with no diagrams in it should
 * never pay for the library.
 *
 * Mermaid holds one theme for every diagram it draws, and it was set once, with
 * the theme of the moment the first diagram appeared: after a switch from dark
 * to light the boxes stayed black on the white page until Stone restarted
 * (decision 683). Each draw now asks for the page's theme, and a change of
 * theme draws every diagram on screen again.
 */
type Mermaid = typeof import('mermaid').default
type MermaidTheme = 'dark' | 'neutral'

let mermaidReady: Promise<Mermaid> | null = null
let mermaidSeq = 0
let themeSet: MermaidTheme | null = null

/** Each diagram's source, by the box it is drawn in, for drawing it again in another theme. */
const sources = new WeakMap<HTMLElement, string>()
/** The last draw asked of each box, so one that finishes after a later one is dropped. */
const latestDraw = new WeakMap<HTMLElement, number>()

function pageTheme(): MermaidTheme {
  return isDarkTheme(document.documentElement.dataset.theme) ? 'dark' : 'neutral'
}

function loadMermaid(): Promise<Mermaid> {
  if (!mermaidReady) {
    mermaidReady = import('mermaid').then((module) => {
      followTheme()
      return module.default
    })
  }
  return mermaidReady
}

function themed(mermaid: Mermaid): Mermaid {
  const theme = pageTheme()
  if (theme !== themeSet) {
    mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme, fontFamily: 'var(--font-ui)' })
    themeSet = theme
  }
  return mermaid
}

/** Draws again every diagram on screen when the page turns dark or light. */
function followTheme(): void {
  let shown = pageTheme()
  new MutationObserver(() => {
    if (pageTheme() === shown) return
    shown = pageTheme()
    for (const wrap of document.querySelectorAll<HTMLElement>('.cm-embed--mermaid')) {
      const source = sources.get(wrap)
      if (source !== undefined) paint(wrap, source)
    }
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
}

/** Draws `source` into `wrap`, leaving what it shows now until the drawing is ready. */
function paint(wrap: HTMLElement, source: string): void {
  sources.set(wrap, source)
  const draw = ++mermaidSeq
  latestDraw.set(wrap, draw)
  void loadMermaid()
    .then((mermaid) => drawMermaid(themed(mermaid), `stone-mermaid-${draw}`, source))
    .then((svg) => {
      if (latestDraw.get(wrap) !== draw) return
      wrap.classList.remove('cm-embed--missing')
      wrap.innerHTML = svg
    })
    .catch((err: Error) => {
      if (latestDraw.get(wrap) !== draw) return
      wrap.classList.add('cm-embed--missing')
      wrap.replaceChildren(...troubleParts(source, err.message))
    })
}

/**
 * Why a diagram would not draw, its source, and the way to the manual, as a broken program figure shows them. The
 * box showed the first line of Mermaid's message, "Parse error on line 3:", which ends at its colon (decision 684).
 * The message is shown whole and in the code font, where its caret lines up under the place it means.
 */
function troubleParts(source: string, message: string): HTMLElement[] {
  const said = document.createElement('pre')
  said.className = 'cm-embed__trouble'
  said.textContent = message.trim() || 'That diagram could not be drawn.'
  const shown = document.createElement('pre')
  shown.className = 'viz__source'
  const code = document.createElement('code')
  code.textContent = `\`\`\`mermaid\n${source}\n\`\`\``
  shown.appendChild(code)
  return [said, shown, manualButton('How mermaid blocks are written', 'writing', 'Diagrams and drawings')]
}

export class MermaidWidget extends WidgetType {
  constructor(readonly source: string) {
    super()
  }

  eq(other: MermaidWidget): boolean {
    return other.source === this.source
  }

  get estimatedHeight(): number {
    return 240
  }

  toDOM(): HTMLElement {
    const wrap = document.createElement('div')
    wrap.className = 'cm-embed cm-embed--mermaid'
    wrap.textContent = 'Rendering diagram…'
    paint(wrap, this.source)
    return blockShell(wrap)
  }

  ignoreEvent(): boolean {
    return false
  }
}
