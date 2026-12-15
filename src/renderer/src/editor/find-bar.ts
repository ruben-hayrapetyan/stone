import { SearchQuery, closeSearchPanel, findNext, findPrevious, getSearchQuery, openSearchPanel, search, setSearchQuery } from '@codemirror/search'
import { StateEffect, StateField, type EditorState, type Extension } from '@codemirror/state'
import { Decoration, EditorView, keymap, type Panel, type ViewUpdate } from '@codemirror/view'
import { countLabel, expandReplacement, keepCase, matchIndex } from '@shared/find-in-note'
import { IS_MAC } from '../lib/keys'
import { findSeed } from './find-seed'
import { composing } from '../lib/composing'
import { yieldingToUser } from './user-keys'

/**
 * Stone's find bar (PROGRESS.md decision 101), in place of CodeMirror's: a
 * count of the matches, finding as you type, finding only inside a selection,
 * and replacing while keeping each match's capitalisation. Matching itself is
 * CodeMirror's, so the overview ruler and F3 keep working; the selection is a
 * filter on its query.
 */

/** Counting stops here: past it the number says only "a lot". */
const MAX_COUNTED = 2000

interface Range {
  from: number
  to: number
}

const setScope = StateEffect.define<Range[] | null>()

/** The selection finding is limited to, kept in place as the note is edited; null when it is not limited. */
const scopeField = StateField.define<Range[] | null>({
  create: () => null,
  update(scope, tr) {
    for (const effect of tr.effects) if (effect.is(setScope)) return effect.value
    if (!scope || !tr.docChanged) return scope
    return scope.map((range) => ({ from: tr.changes.mapPos(range.from, -1), to: tr.changes.mapPos(range.to, 1) }))
  },
  provide: (field) =>
    EditorView.decorations.compute([field], (state) => {
      const scope = state.field(field)
      if (!scope) return Decoration.none
      return Decoration.set(scope.filter((range) => range.to > range.from).map((range) => Decoration.mark({ class: 'cm-find-scope' }).range(range.from, range.to)), true)
    })
})

const setKeepCase = StateEffect.define<boolean>()

/** Keep case, held by the editor as its query holds the bar's other switches, so closing the bar keeps it too. */
const keepCaseField = StateField.define<boolean>({
  create: () => false,
  update: (on, tr) => tr.effects.reduce((value, effect) => (effect.is(setKeepCase) ? effect.value : value), on)
})

/** Marks the query opening the bar put in, which its fields show even while one of them has focus. */
const seeded = StateEffect.define<null>()

function inScope(_match: string, state: EditorState, from: number, to: number): boolean {
  const scope = state.field(scopeField, false)
  return !scope || scope.some((range) => from >= range.from && to <= range.to)
}

/** A match, with its groups when it was found by a regular expression. */
interface Match extends Range {
  match?: RegExpExecArray
}

function matchesIn(state: EditorState, limit = Infinity): { list: Match[]; capped: boolean } {
  const query = getSearchQuery(state)
  const list: Match[] = []
  if (!query.valid || !query.search) return { list, capped: false }
  // A regular expression's cursor runs it on the text around each match, so its groups and lookarounds are right.
  const cursor = query.getCursor(state) as Iterator<Match>
  for (let next = cursor.next(); !next.done; next = cursor.next()) {
    if (list.length >= limit) return { list, capped: true }
    list.push({ from: next.value.from, to: next.value.to, match: next.value.match })
  }
  return { list, capped: false }
}

/** Selects the first match at or after a point, round to the start; the way a field typed into finds. */
function selectFrom(view: EditorView, pos: number): void {
  const { list } = matchesIn(view.state, MAX_COUNTED)
  const match = list.find((range) => range.from >= pos) ?? list[0]
  if (match) view.dispatch({ selection: { anchor: match.from, head: match.to }, scrollIntoView: true, userEvent: 'select.search' })
}

function button(label: string, text: string, run: () => void, toggle = false): HTMLButtonElement {
  const element = document.createElement('button')
  element.type = 'button'
  element.className = toggle ? 'cm-find__toggle' : 'cm-find__button'
  element.textContent = text
  element.title = label
  element.setAttribute('aria-label', label)
  if (toggle) element.setAttribute('aria-pressed', 'false')
  element.onmousedown = (event) => event.preventDefault()
  element.onclick = run
  return element
}

function field(label: string, value: string): HTMLInputElement {
  const input = document.createElement('input')
  input.className = 'cm-find__field'
  input.value = value
  input.placeholder = label
  input.spellcheck = false
  input.setAttribute('aria-label', label)
  return input
}

/** The letter of a key pressed with Alt, which on a Mac types a symbol rather than the letter. */
const letterOf = (event: KeyboardEvent): string => (event.code.startsWith('Key') ? event.code.slice(3) : event.key).toLowerCase()

class FindPanel implements Panel {
  readonly dom = document.createElement('div')
  readonly top = true
  private readonly find: HTMLInputElement
  private readonly replace: HTMLInputElement
  private readonly count = document.createElement('span')
  private readonly toggles: Record<'caseSensitive' | 'wholeWord' | 'regexp' | 'inSelection' | 'keepCase', HTMLButtonElement>
  /** What was selected when the bar opened, or selected since: what "in selection" limits finding to. */
  private remembered: Range[]

  constructor(private readonly view: EditorView) {
    const query = getSearchQuery(view.state)
    this.remembered = view.state.selection.ranges.filter((range) => !range.empty).map(({ from, to }) => ({ from, to }))
    this.find = field('Find', query.search)
    this.find.setAttribute('main-field', 'true')
    this.replace = field('Replace', query.replace)
    this.count.className = 'cm-find__count'
    this.count.setAttribute('aria-live', 'polite')
    this.toggles = {
      caseSensitive: button('Match case', 'Aa', () => this.flip('caseSensitive'), true),
      wholeWord: button('Match whole word', 'ab', () => this.flip('wholeWord'), true),
      regexp: button('Use regular expression', '.*', () => this.flip('regexp'), true),
      inSelection: button('Find in selection', '≡', () => this.flip('inSelection'), true),
      keepCase: button('Keep case', 'AB', () => this.flip('keepCase'), true)
    }
    this.press('caseSensitive', query.caseSensitive)
    this.press('wholeWord', query.wholeWord)
    this.press('regexp', query.regexp)
    this.press('inSelection', view.state.field(scopeField) !== null)
    this.press('keepCase', view.state.field(keepCaseField))

    const findRow = document.createElement('div')
    findRow.className = 'cm-find__row'
    findRow.append(
      this.find,
      this.toggles.caseSensitive,
      this.toggles.wholeWord,
      this.toggles.regexp,
      this.toggles.inSelection,
      this.count,
      button('Previous match', '↑', () => findPrevious(view)),
      button('Next match', '↓', () => findNext(view)),
      button('Close', '×', () => this.close())
    )
    const replaceRow = document.createElement('div')
    replaceRow.className = 'cm-find__row'
    replaceRow.append(this.replace, this.toggles.keepCase, button('Replace this match', 'Replace', () => this.replaceOne()), button('Replace all', 'All', () => this.replaceAll()))
    this.dom.className = 'cm-find'
    this.dom.append(findRow, replaceRow)

    this.find.addEventListener('input', () => {
      this.commit()
      selectFrom(view, view.state.selection.main.from)
    })
    this.replace.addEventListener('input', () => this.commit())
    this.dom.addEventListener('keydown', (event) => this.keydown(event))
  }

  mount(): void {
    this.find.select()
    this.showCount()
  }

  update(update: ViewUpdate): void {
    for (const tr of update.transactions) {
      if (tr.selection && !tr.docChanged && !tr.isUserEvent('select.search')) {
        const chosen = tr.selection.ranges.filter((range) => !range.empty).map(({ from, to }) => ({ from, to }))
        if (chosen.length > 0) this.remembered = chosen
      }
    }
    const query = getSearchQuery(update.state)
    if (update.transactions.some((tr) => tr.effects.some((effect) => effect.is(seeded)))) {
      this.find.value = query.search
      this.replace.value = query.replace
      if (document.activeElement === this.find) this.find.select()
    } else if (query.search !== this.find.value && document.activeElement !== this.find) this.find.value = query.search
    if (update.docChanged || update.selectionSet || getSearchQuery(update.startState) !== query) this.showCount()
  }

  /** A closed bar no longer limits finding, which F3 and the overview ruler also use. */
  destroy(): void {
    requestAnimationFrame(() => {
      if (this.view.state.field(scopeField, false)) this.view.dispatch({ effects: setScope.of(null) })
    })
  }

  private press(name: keyof FindPanel['toggles'], on: boolean): void {
    this.toggles[name].setAttribute('aria-pressed', String(on))
  }

  private isOn(name: keyof FindPanel['toggles']): boolean {
    return this.toggles[name].getAttribute('aria-pressed') === 'true'
  }

  private flip(name: keyof FindPanel['toggles']): void {
    const on = !this.isOn(name)
    this.press(name, on)
    if (name === 'keepCase') this.view.dispatch({ effects: setKeepCase.of(on) })
    else if (name === 'inSelection') {
      const line = this.view.state.doc.lineAt(this.view.state.selection.main.head)
      const scope = this.remembered.length > 0 ? this.remembered : [{ from: line.from, to: line.to }]
      this.view.dispatch({ effects: setScope.of(on ? scope : null) })
      this.commit()
    } else this.commit()
  }

  private commit(): void {
    const query = new SearchQuery({
      search: this.find.value,
      replace: this.replace.value,
      caseSensitive: this.isOn('caseSensitive'),
      wholeWord: this.isOn('wholeWord'),
      regexp: this.isOn('regexp'),
      // As VS Code reads it: a backslash is one only in a regular expression.
      literal: true,
      test: inScope
    })
    this.view.dispatch({ effects: setSearchQuery.of(query) })
  }

  private showCount(): void {
    const query = getSearchQuery(this.view.state)
    if (!query.search) this.count.textContent = ''
    else if (!query.valid) this.count.textContent = 'Not a valid expression'
    else {
      const { list, capped } = matchesIn(this.view.state, MAX_COUNTED)
      const { from, to } = this.view.state.selection.main
      this.count.textContent = countLabel(matchIndex(list, from, to), list.length, capped)
    }
  }

  private replacementFor(text: string, match: RegExpExecArray | undefined): string {
    const query = getSearchQuery(this.view.state)
    const replaced = query.regexp && match ? expandReplacement(query.replace, match) : query.replace
    return this.view.state.field(keepCaseField) ? keepCase(text, replaced) : replaced
  }

  private replaceOne(): void {
    const { state } = this.view
    const { from, to } = state.selection.main
    const { list } = matchesIn(state)
    const index = matchIndex(list, from, to)
    if (index === null) {
      findNext(this.view)
      return
    }
    const insert = this.replacementFor(state.sliceDoc(from, to), list[index].match)
    this.view.dispatch({ changes: { from, to, insert }, selection: { anchor: from + insert.length }, userEvent: 'input.replace' })
    selectFrom(this.view, from + insert.length)
  }

  private replaceAll(): void {
    const { state } = this.view
    const changes = matchesIn(state).list.map(({ from, to, match }) => ({ from, to, insert: this.replacementFor(state.sliceDoc(from, to), match) }))
    if (changes.length > 0) this.view.dispatch({ changes, userEvent: 'input.replace.all' })
  }

  private close(): void {
    closeSearchPanel(this.view)
    this.view.focus()
  }

  private keydown(event: KeyboardEvent): void {
    if (composing(event)) return
    const toggleKey = event.altKey && (IS_MAC ? event.metaKey : !event.ctrlKey && !event.metaKey)
    const toggle = toggleKey ? ({ c: 'caseSensitive', w: 'wholeWord', r: 'regexp', l: 'inSelection', p: 'keepCase' } as const)[letterOf(event) as 'c'] : undefined
    let handled = true
    if (toggle) this.flip(toggle)
    else if (event.altKey && (event.metaKey || event.ctrlKey) && letterOf(event) === 'f') this.replace.select()
    else if (event.key === 'Escape') this.close()
    else if (event.key === 'Enter' && event.target === this.replace) {
      if (event.metaKey || event.ctrlKey) this.replaceAll()
      else this.replaceOne()
    } else if (event.key === 'Enter' && event.target === this.find) {
      if (event.shiftKey) findPrevious(this.view)
      else findNext(this.view)
    } else handled = false
    if (handled) {
      event.preventDefault()
      event.stopPropagation()
    }
  }
}

/**
 * Opens the bar, or goes back to it, starting from the selection or the word at the caret (decisions 144 and
 * 148). CodeMirror's opening puts a selection in by itself, dropping the replacement and the "in selection"
 * limit, so the whole query is put back after it, with the bar's switches as they were.
 */
function openWithSeed(view: EditorView): void {
  const before = getSearchQuery(view.state)
  const search = findSeed(view.state, before.regexp) ?? before.search
  openSearchPanel(view)
  const { replace, caseSensitive, wholeWord, regexp, test } = before
  const query = new SearchQuery({ search, replace, caseSensitive, wholeWord, regexp, literal: true, test })
  view.dispatch({ effects: [setSearchQuery.of(query), seeded.of(null)] })
}

export function openFind(view: EditorView): boolean {
  openWithSeed(view)
  return true
}

/** Opens the bar with the replace field ready, as VS Code's Replace does. */
export function openReplace(view: EditorView): boolean {
  openWithSeed(view)
  const focusReplace = (): void => view.dom.querySelector<HTMLInputElement>('.cm-find [aria-label="Replace"]')?.select()
  focusReplace()
  requestAnimationFrame(focusReplace)
  return true
}

const findTheme = EditorView.baseTheme({
  '.cm-find': { display: 'flex', flexDirection: 'column', gap: '6px', padding: '8px 10px', fontFamily: 'var(--font-ui)', fontSize: 'var(--t-sm)' },
  '.cm-find__row': { display: 'flex', alignItems: 'center', gap: '4px' },
  '.cm-find__field': {
    width: '260px',
    height: '26px',
    padding: '0 8px',
    border: '1px solid var(--border-hair)',
    borderRadius: 'var(--r-sm)',
    backgroundColor: 'var(--bg-input)',
    color: 'var(--text)',
    font: 'inherit'
  },
  '.cm-find__field:focus': { outline: 'none', borderColor: 'var(--accent)', boxShadow: '0 0 0 2px var(--accent-soft)' },
  '.cm-find__toggle, .cm-find__button': {
    height: '24px',
    minWidth: '24px',
    padding: '0 6px',
    border: '1px solid transparent',
    borderRadius: 'var(--r-sm)',
    backgroundColor: 'transparent',
    color: 'var(--text-muted)',
    font: 'inherit',
    cursor: 'pointer'
  },
  '.cm-find__toggle': { fontFamily: 'var(--font-mono)', fontSize: 'var(--t-xs)' },
  '.cm-find__toggle:hover, .cm-find__button:hover': { backgroundColor: 'var(--bg-hover)', color: 'var(--text)' },
  '.cm-find__toggle[aria-pressed="true"]': { backgroundColor: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--text)' },
  '.cm-find__count': { minWidth: '96px', padding: '0 6px', color: 'var(--text-muted)', fontSize: 'var(--t-xs)', fontVariantNumeric: 'tabular-nums' },
  '.cm-find-scope': { backgroundColor: 'var(--bg-hover)' }
})

export function findBar(): Extension {
  return [
    findTheme,
    scopeField,
    keepCaseField,
    search({ top: true, createPanel: (view) => new FindPanel(view) }),
    keymap.of(
      yieldingToUser([
        { key: 'Mod-f', run: openFind },
        { key: 'Mod-Alt-f', run: openReplace },
        ...(IS_MAC ? [] : [{ key: 'Mod-h', run: openReplace }])
      ])
    )
  ]
}
