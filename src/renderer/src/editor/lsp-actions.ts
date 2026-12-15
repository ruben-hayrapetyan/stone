import { Prec, StateEffect, StateField, type Extension } from '@codemirror/state'
import { EditorView, keymap, showTooltip, type Tooltip } from '@codemirror/view'
import { docText } from '@shared/lsp-docs'
import { noteStem } from '@shared/file-names'
import { changeReport, insideBlocks, textChanges, type ChangeCounts, type LspEdits, type LspPlace } from '@shared/lsp-edits'
import { IS_MAC } from '../lib/keys'
import { useStone } from '../store'
import { requestAt } from './lsp'
import { yieldingToUser } from './user-keys'

/**
 * Going to code and changing it through the block's language server
 * (PROGRESS.md decision 100): F12 and Mod-click go to a definition, Shift-F12
 * lists references, F2 renames and Mod-. offers fixes. The keys belong to the
 * editor, so they do nothing in prose and F2 in the file tree still renames
 * the file. A definition outside the note's vault is shown, not opened, in a
 * read-only peek under the cursor.
 */

type Request = NonNullable<ReturnType<typeof requestAt>>

/** What the arrow keys and Enter do while a list is shown. */
interface ListKeys {
  move: (by: number) => void
  pick: () => void
}

interface Shown {
  tooltip: Tooltip
  keys: ListKeys | null
}

const show = StateEffect.define<Shown | null>()

const shownField = StateField.define<Shown | null>({
  create: () => null,
  update(value, tr) {
    for (const effect of tr.effects) if (effect.is(show)) return effect.value
    return tr.docChanged || tr.selection ? null : value
  },
  provide: (field) => showTooltip.compute([field], (state) => state.field(field)?.tooltip ?? null)
})

const toast = (message: string): void => useStone.getState().toast(message)

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  node.className = className
  node.textContent = text
  return node
}

// ---------------------------------------------------------------- places

function placeName(place: LspPlace, notePath: string): string {
  const { target } = place
  if (target.kind === 'note') return target.notePath === notePath ? '' : noteStem(target.notePath)
  return target.kind === 'file' ? target.relPath : target.path
}

function peek(view: EditorView, place: LspPlace, notePath: string): void {
  const context = place.context ?? { first: place.line, lines: [place.text] }
  const tooltip: Tooltip = {
    pos: view.state.selection.main.head,
    above: false,
    create: () => {
      const dom = element('div', 'cm-lsp-peek')
      // The file's name first, its folder after in a quieter colour, so a long path cut short keeps the name.
      const name = placeName(place, notePath)
      const where = element('div', 'cm-lsp-peek__where')
      where.title = `${name}:${place.line + 1}`
      where.append(element('span', 'cm-lsp-peek__file', `${name.split('/').pop()}:${place.line + 1}`), ' ', element('span', 'cm-lsp-peek__folder', name.split('/').slice(0, -1).join('/')))
      dom.append(where)
      const code = element('pre', 'cm-lsp-peek__code')
      context.lines.forEach((text, index) => {
        const row = element('div', context.first + index === place.line ? 'cm-lsp-peek__line cm-lsp-peek__line--target' : 'cm-lsp-peek__line', text || ' ')
        code.append(row)
      })
      dom.append(code)
      return { dom }
    }
  }
  view.dispatch({ effects: show.of({ tooltip, keys: null }) })
}

/** The caret to a place in this note, the place's note opened at it, or a peek at anywhere else. */
function goTo(view: EditorView, place: LspPlace, notePath: string): void {
  const { target } = place
  if (target.kind === 'note' && target.notePath === notePath) {
    const line = view.state.doc.line(Math.min(place.line + 1, view.state.doc.lines))
    view.dispatch({ selection: { anchor: line.from + Math.min(place.character, line.length) }, scrollIntoView: true, effects: show.of(null) })
    view.focus()
  } else if (target.kind === 'note') {
    void useStone.getState().openNote(target.notePath, { line: place.line })
  } else peek(view, place, notePath)
}

// ---------------------------------------------------------------- lists

function showList(view: EditorView, rows: { label: string[]; run: () => void }[]): void {
  let active = 0
  const items: HTMLElement[] = []
  const mark = (): void => items.forEach((item, index) => item.classList.toggle('cm-lsp-list__item--active', index === active))
  const keys: ListKeys = {
    move: (by) => {
      active = (active + by + rows.length) % rows.length
      mark()
      items[active]?.scrollIntoView({ block: 'nearest' })
    },
    pick: () => rows[active].run()
  }
  const tooltip: Tooltip = {
    pos: view.state.selection.main.head,
    above: false,
    create: () => {
      const dom = element('div', 'cm-lsp-list')
      dom.setAttribute('role', 'listbox')
      rows.forEach((row, index) => {
        const item = element('div', 'cm-lsp-list__item')
        item.setAttribute('role', 'option')
        row.label.forEach((part, at) => {
          if (at > 0) item.append(' ')
          if (part) item.append(element('span', at === row.label.length - 1 ? 'cm-lsp-list__text' : 'cm-lsp-list__where', part))
        })
        item.onmousedown = (event) => {
          event.preventDefault()
          active = index
          row.run()
        }
        items.push(item)
        dom.append(item)
      })
      mark()
      return { dom }
    }
  }
  view.dispatch({ effects: show.of({ tooltip, keys }) })
}

// ---------------------------------------------------------------- edits

/** Makes a rename's or fix's edits: this note's in the editor as one step, the rest by the main process. */
async function applyEdits(view: EditorView, request: Request, result: LspEdits): Promise<void> {
  const counts: Required<ChangeCounts> = { places: 0, files: 0, outsideVault: 0, outsideBlocks: 0, stale: 0, skipped: result.skipped }
  const mine = result.files.filter((file) => file.target.kind === 'note' && file.target.notePath === request.notePath)
  for (const file of mine) {
    const now = view.state.doc.toString()
    // Read as the server's document was: one block's for a language with no notebook (decision 514).
    const part = file.target.kind === 'note' ? (file.target.part ?? null) : null
    if (file.seen !== null && docText(now, request.langId, part) !== file.seen) {
      counts.stale++
      continue
    }
    const { kept, outside } = insideBlocks(now, request.langId, file.edits)
    counts.outsideBlocks += outside
    if (kept.length === 0) continue
    view.dispatch({ changes: textChanges(now, kept), userEvent: 'input.rename', effects: show.of(null) })
    counts.places += kept.length
    counts.files++
  }
  const others = result.files.filter((file) => !mine.includes(file))
  if (others.length > 0) {
    const elsewhere = await window.stone.lsp.applyElsewhere({ langId: request.langId, files: others })
    for (const key of Object.keys(elsewhere) as (keyof typeof elsewhere)[]) counts[key] += elsewhere[key] ?? 0
  }
  const quiet = counts.places > 0 && counts.files <= 1 && !counts.outsideVault && !counts.outsideBlocks && !counts.stale && !counts.skipped
  if (!quiet) toast(changeReport(counts))
}

// ---------------------------------------------------------------- actions

function goToDefinitionAt(view: EditorView, pos: number): boolean {
  const request = requestAt(view.state, pos)
  if (!request) return false
  void window.stone.lsp.definition(request).then((places) => {
    if (places.length === 0) toast('No definition was found for this.')
    else goTo(view, places[0], request.notePath)
  })
  return true
}

export const goToDefinition = (view: EditorView): boolean => goToDefinitionAt(view, view.state.selection.main.head)

export function findReferences(view: EditorView): boolean {
  const request = requestAt(view.state, view.state.selection.main.head)
  if (!request) return false
  void window.stone.lsp.references(request).then((places) => {
    if (places.length === 0) toast('No references were found for this.')
    else showList(view, places.map((place) => ({ label: [placeName(place, request.notePath), `Ln ${place.line + 1}`, place.text.trim()], run: () => goTo(view, place, request.notePath) })))
  })
  return true
}

export function renameSymbol(view: EditorView): boolean {
  const head = view.state.selection.main.head
  if (!requestAt(view.state, head)) return false
  const word = view.state.wordAt(head)
  void (async () => {
    const newName = await useStone.getState().askText({ title: 'Rename', value: word ? view.state.sliceDoc(word.from, word.to) : '', confirmLabel: 'Rename' })
    // Asked again: the note may have changed while the question was open.
    const request = requestAt(view.state, Math.min(head, view.state.doc.length))
    if (!newName?.trim() || !request) return
    await applyEdits(view, request, await window.stone.lsp.rename({ ...request, newName: newName.trim() }))
  })()
  return true
}

export function quickFix(view: EditorView): boolean {
  const head = view.state.selection.main.head
  const request = requestAt(view.state, head)
  if (!request) return false
  void window.stone.lsp.codeActions(request).then((fixes) => {
    if (fixes.length === 0) {
      toast('There are no fixes here.')
      return
    }
    showList(
      view,
      fixes.map((fix) => ({
        label: [fix.title],
        run: () => {
          view.dispatch({ effects: show.of(null) })
          const now = requestAt(view.state, Math.min(head, view.state.doc.length)) ?? request
          void window.stone.lsp.runAction({ ...now, action: fix.action }).then((result) => applyEdits(view, now, result))
        }
      }))
    )
  })
  return true
}

const listKeys = (run: (keys: ListKeys) => void) => (view: EditorView): boolean => {
  const keys = view.state.field(shownField)?.keys
  if (!keys) return false
  run(keys)
  return true
}

const actionKeys = Prec.highest(
  keymap.of(yieldingToUser([
    { key: 'ArrowDown', run: listKeys((keys) => keys.move(1)) },
    { key: 'ArrowUp', run: listKeys((keys) => keys.move(-1)) },
    { key: 'Enter', run: listKeys((keys) => keys.pick()) },
    {
      key: 'Escape',
      run: (view) => {
        if (!view.state.field(shownField)) return false
        view.dispatch({ effects: show.of(null) })
        return true
      }
    },
    { key: 'F12', run: goToDefinition },
    { key: 'Shift-F12', run: findReferences },
    { key: 'F2', run: renameSymbol },
    { key: 'Mod-.', run: quickFix }
  ]))
)

/** Mod-click on a name in a block goes to its definition, as in VS Code; anywhere else it is left alone. */
const modClick = EditorView.domEventHandlers({
  mousedown(event, view) {
    if (!(IS_MAC ? event.metaKey : event.ctrlKey) || event.button !== 0) return false
    const pos = view.posAtCoords({ x: event.clientX, y: event.clientY })
    if (pos === null || !view.state.wordAt(pos)) return false
    if (!goToDefinitionAt(view, pos)) return false
    event.preventDefault()
    return true
  }
})

export const languageServerActions: Extension = [shownField, actionKeys, modClick]
