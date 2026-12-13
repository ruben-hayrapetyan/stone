import { StateEffect, StateField, type EditorState, type Extension } from '@codemirror/state'
import { Decoration, EditorView, ViewPlugin, hoverTooltip, showTooltip, type DecorationSet, type Tooltip, type ViewUpdate } from '@codemirror/view'
import type { CompletionContext, CompletionResult } from '@codemirror/autocomplete'
import { hoverBlocks, type HoverBlock, type HoverPart } from '@shared/hover-markdown'
import { serverDocAt, serverDocs, type LspDiagnostic } from '@shared/lsp-docs'
import { useStone } from '../store'
import { notePathFacet } from './run-code'
import { diagnosticsFor, subscribeDiagnostics } from '../lsp-state'

/**
 * Language servers in a note's code blocks, as VS Code's language extensions
 * give them: completion, a hover, the signature of the call being typed, and
 * the server's problems underlined. Everything here asks main, which answers
 * with nothing while servers are off, so none of it costs anything then.
 */

/** Quiet for this long after typing before the server is shown the new text. */
const SYNC_DELAY_MS = 350

const serversOn = (): boolean => useStone.getState().settings?.languageServers === true

/** What to ask the server about a position, or null when it is not in a block of a language with one. */
export function requestAt(state: EditorState, pos: number) {
  const notePath = state.facet(notePathFacet)
  if (!notePath || !serversOn()) return null
  const line = state.doc.lineAt(pos)
  // The document holding the block: all of a notebook language's blocks, or this block alone (decision 514).
  const doc = serverDocAt(state.doc.toString(), line.number - 1)
  if (!doc) return null
  return { notePath, ...doc, line: line.number - 1, character: pos - line.from }
}

export async function lspComplete(context: CompletionContext): Promise<CompletionResult | null> {
  const request = requestAt(context.state, context.pos)
  if (!request) return null
  const word = context.matchBefore(/\w+/)
  const afterDot = context.state.sliceDoc(context.pos - 1, context.pos) === '.'
  if (!word && !afterDot && !context.explicit) return null
  const items = await window.stone.lsp.complete(request)
  if (!items || items.length === 0) return null
  return {
    from: word?.from ?? context.pos,
    options: items.map((item) => ({ label: item.label, type: item.type, detail: item.detail, apply: item.insert })),
    validFor: /^\w*$/
  }
}

function partsOf(parts: HoverPart[]): Node[] {
  return parts.map((part) => {
    if (!part.code && !part.strong) return document.createTextNode(part.text)
    const el = document.createElement(part.code ? 'code' : 'strong')
    el.textContent = part.text
    return el
  })
}

/** Built from text alone (decision 156): what a server sends is never made into HTML. */
function blockElement(block: HoverBlock): HTMLElement {
  if (block.kind === 'rule') return document.createElement('hr')
  if (block.kind === 'code') {
    const pre = document.createElement('pre')
    pre.className = 'cm-lsp-hover__code'
    pre.textContent = block.text
    return pre
  }
  const el = document.createElement('div')
  el.className = block.kind === 'heading' ? 'cm-lsp-hover__head' : 'cm-lsp-hover__text'
  el.append(...partsOf(block.parts))
  return el
}

const lspHover = hoverTooltip(async (view, pos) => {
  const request = requestAt(view.state, pos)
  if (!request) return null
  const text = await window.stone.lsp.hover(request)
  if (!text) return null
  return {
    pos,
    above: true,
    create: () => {
      const dom = document.createElement('div')
      dom.className = 'cm-lsp-hover'
      dom.append(...hoverBlocks(text).map(blockElement))
      return { dom }
    }
  }
})

// ---------------------------------------------------------------- problems

const setProblems = StateEffect.define<DecorationSet>()

function problemMarks(state: EditorState, items: LspDiagnostic[]): DecorationSet {
  const doc = state.doc
  const marks = items.flatMap((item) => {
    if (item.line + 1 > doc.lines || item.toLine + 1 > doc.lines) return []
    const start = doc.line(item.line + 1)
    const end = doc.line(item.toLine + 1)
    const from = start.from + Math.min(item.from, start.length)
    let to = end.from + Math.min(item.to, end.length)
    // A problem at a point, such as a missing bracket, still gets a character to underline.
    if (to <= from) to = Math.min(from + 1, start.to)
    if (to <= from) return []
    return [Decoration.mark({ class: `cm-lsp-${item.severity}`, attributes: { title: item.message } }).range(from, to)]
  })
  return Decoration.set(marks, true)
}

const problems = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update: (marks, tr) => {
    for (const effect of tr.effects) if (effect.is(setProblems)) return effect.value
    return marks.map(tr.changes)
  },
  provide: (field) => EditorView.decorations.from(field)
})

const docKey = ({ langId, part }: { langId: string; part: number | null }): string => `${langId}#${part ?? ''}`

function keyDoc(key: string): { langId: string; part: number | null } {
  const [langId, part] = key.split('#')
  return { langId, part: part ? Number(part) : null }
}

/** Keeps the server's copy of the note current, and the note's marks current with the server. */
const syncWithServers = ViewPlugin.fromClass(
  class {
    timer: ReturnType<typeof setTimeout> | null = null
    off: () => void
    /** The documents last shown, `c#2` for a block's own, so one whose block has gone can be emptied. */
    shown = new Set<string>()

    constructor(readonly view: EditorView) {
      this.off = subscribeDiagnostics(() => this.showProblems())
      this.schedule()
      this.showProblems()
    }

    update(update: ViewUpdate): void {
      if (update.docChanged) this.schedule()
    }

    schedule(): void {
      if (this.timer) clearTimeout(this.timer)
      this.timer = setTimeout(() => this.sync(), SYNC_DELAY_MS)
    }

    sync(): void {
      const notePath = this.view.state.facet(notePathFacet)
      if (!notePath || !serversOn()) return
      const docs = serverDocs(this.view.state.doc.toString())
      for (const doc of docs) void window.stone.lsp.sync({ notePath, ...doc })
      // A block taken out, or a language's last, leaves its document empty, so its problems go with it.
      const now = new Set(docs.map(docKey))
      const blank = '\n'.repeat(this.view.state.doc.lines - 1)
      for (const key of this.shown) {
        if (!now.has(key)) void window.stone.lsp.sync({ notePath, ...keyDoc(key), text: blank })
      }
      this.shown = now
    }

    showProblems(): void {
      const notePath = this.view.state.facet(notePathFacet)
      const items = notePath && serversOn() ? diagnosticsFor(notePath) : []
      // Dispatched a frame later: this can be called from inside an update.
      requestAnimationFrame(() => this.view.dispatch({ effects: setProblems.of(problemMarks(this.view.state, items)) }))
    }

    destroy(): void {
      if (this.timer) clearTimeout(this.timer)
      this.off()
    }
  }
)

// ---------------------------------------------------------------- signatures

const setSignature = StateEffect.define<Tooltip | null>()

const signature = StateField.define<Tooltip | null>({
  create: () => null,
  update: (tip, tr) => {
    for (const effect of tr.effects) if (effect.is(setSignature)) return effect.value
    if (!tip) return null
    // Gone once the caret leaves the line, or the call is closed.
    const head = tr.state.selection.main.head
    if (tr.state.doc.lineAt(head).number !== tr.state.doc.lineAt(Math.min(tip.pos, tr.state.doc.length)).number) return null
    if (tr.isUserEvent('input') && tr.state.sliceDoc(head - 1, head) === ')') return null
    return { ...tip, pos: head }
  },
  provide: (field) => showTooltip.from(field)
})

const askForSignature = EditorView.updateListener.of((update) => {
  if (!update.docChanged || !update.transactions.some((tr) => tr.isUserEvent('input'))) return
  const head = update.state.selection.main.head
  const typed = update.state.sliceDoc(head - 1, head)
  if (typed !== '(' && typed !== ',' && !update.state.field(signature)) return
  const request = requestAt(update.state, head)
  if (!request) return
  void window.stone.lsp.signature(request).then((parts) => {
    const view = update.view
    if (!parts || view.state.selection.main.head !== head) return
    view.dispatch({
      effects: setSignature.of({
        pos: head,
        above: true,
        create: () => {
          const dom = document.createElement('div')
          dom.className = 'cm-lsp-signature'
          const bold = document.createElement('b')
          bold.textContent = parts.active
          dom.append(parts.before, bold, parts.after)
          return { dom }
        }
      })
    })
  })
})

const closeSignature = EditorView.domEventHandlers({
  keydown: (event, view) => {
    if (event.key !== 'Escape' || !view.state.field(signature)) return false
    view.dispatch({ effects: setSignature.of(null) })
    return true
  }
})

export const languageServerFeatures: Extension = [lspHover, problems, syncWithServers, signature, askForSignature, closeSignature]
