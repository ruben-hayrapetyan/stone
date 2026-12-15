import { useEffect, useMemo, useRef } from 'react'
import { codeBlockGuides } from './code-guides'
import { wordWrap as wrapLines } from './word-wrap'
import { languageServerFeatures, lspComplete } from './lsp'
import { languageServerActions } from './lsp-actions'
import { findBar } from './find-bar'
import { debuggerMarks } from './breakpoints'
import { pairEditing } from './pair-keys'
import { noteProblemMarks } from './note-problems'
import { comparisonSlot } from './compare'
import { gitMarks } from './git-marks'
import { fromStore, isEdit, mirrorChange } from './store-sync'
import { Compartment, EditorSelection, EditorState, type Extension } from '@codemirror/state'
import {
  EditorView,
  keymap,
  drawSelection,
  placeholder
} from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { searchKeymap } from '@codemirror/search'
import {
  acceptCompletion,
  autocompletion,
  closeBrackets,
  completionKeymap,
  insertCompletionText,
  type Completion,
  type CompletionContext,
  type CompletionResult
} from '@codemirror/autocomplete'
import {
  deleteMarkupBackward,
  insertNewlineContinueMarkup,
  markdown,
  markdownLanguage
} from '@codemirror/lang-markdown'
import { languages } from '@codemirror/language-data'
import {
  bracketMatching,
  indentOnInput,
  syntaxHighlighting,
  HighlightStyle,
  LanguageDescription
} from '@codemirror/language'
import { tags } from '@lezer/highlight'
import { vim } from '@replit/codemirror-vim'
import type { NoteMeta } from '@shared/types'
import { cycleStatus, isTaskLine, linesWithStatus, parseTaskLine } from '@shared/task-syntax'
import { assetPlace, isExternalUrl } from '@shared/attachments'
import { isBoardName } from '@shared/board-links'
import { openBoardNamed } from '../open-board'
import { openVaultFile } from '../open-file'
import { linkNameFor } from '@shared/link-name'
import { TAG_CHARS, tagBeingTyped } from '@shared/note-tags'
import { fenceInfo } from '@shared/code-langs'
import { isFoldable, livePreview, toggleFold } from './live-preview'
import { closeComments } from './close-comments'
import { blockHandles } from './blocks'
import { notePathFacet } from './run-code'
import { openingCaret } from './title-line'
import { slashMenu } from './slash'
import { blockComplete } from './block-complete'
import { codeComplete, inProse, latexComplete } from './intellisense'
import { insertMath, linkPastedUrl, setBlockKind, wrapSelection } from './format'
import {
  continueTask,
  indentListItem,
  moveListItemDown,
  moveListItemUp,
  outdentListItem,
  removeListMarkup
} from './lists'
import { selectionToolbar } from './selection-toolbar'
import { tabRelease } from './tab-release'
import { wordUndo } from './word-undo'
import { endEmptyItem } from './list-enter'
import { proseTab } from './prose-tab'
import { multipleCursors } from './multi-cursor'
import { codeBlockIndent } from './code-indent'
import { codeLineNumbers } from './code-line-numbers'
import { vscodeLineKeys } from './vscode-keys'
import type { LinkOpen } from '../lib/link-open'
import { insideOpenLink, linkInsertion, linkSectionTyped, sectionOptions } from '../lib/link-complete'
import { htmlWorthConverting } from '../lib/paste-html'
import { buildLinkIndex, resolveName } from '@shared/link-index'
import { fontMetrics, widgetHeights } from './measure'
import { resumable } from './resume-state'
import { publishCursor } from './status-feed'
import { pageScroller } from './page-scroller'
import { firstLineInSight, tabTopLines } from './note-places'
import { tabPlaceKey } from '../lib/tab-places'
import { stickyScroll } from './sticky-scroll'
import { overviewRuler } from './overview-ruler'
import { snippetSource } from './snippet-complete'
import {
  activeEditor,
  blockInsertion,
  clearActiveEditor,
  editorFor,
  registerEditor,
  setActiveEditor,
  trackFocus,
  unregisterEditor
} from './insert'
import { useStone } from '../store'
import { filePathOf, markdownLinkGoal, type LinkGoal } from '@shared/markdown-link'
import { noteStem } from '@shared/file-names'
import { notSavedMessage } from '../pick-attachments'
import { findEmoji } from '../lib/emoji'
import { leftToApp } from '../lib/editor-keys'
import { IS_MAC } from '../lib/keys'
import { revealRange, type LineMatch } from '../lib/reveal-range'
import { earlierPath, onNotesMoved } from '../lib/doc-moves'
import { conflictMarkers } from './conflict-markers'

/**
 * Which grammar highlights a fence.
 *
 * A list would do, except for the `!` that turns a block's suggestions off:
 * `` ```!python `` is still Python and still has to be coloured like it, so the
 * info string is read through `fenceInfo` before the name is looked up. Fuzzy
 * matching is on, which is how `c++`, `js` and `Rust` all find their language.
 */
function fenceHighlighter(info: string): LanguageDescription | null {
  const { name } = fenceInfo(info)
  return name ? LanguageDescription.matchLanguageName(languages, name, true) : null
}

/**
 * CodeMirror injects its own base styles at a specificity plain CSS cannot beat,
 * which is why the editor rendered in monospace with a phantom left indent no
 * matter what the stylesheet said. Anything structural has to be set here.
 */
function makeStoneTheme(dark: boolean): Extension {
  return EditorView.theme(STONE_THEME_SPEC, { dark })
}

/**
 * `dark` is not cosmetic here. CodeMirror's base theme carries `&light` and
 * `&dark` variants, and with no flag it assumes light — which is why ⌘F used to
 * open a `#f5f5f5` panel with black text in the middle of the dark theme. The
 * search panel is the one CodeMirror surface Stone does not restyle itself.
 */
const STONE_THEME_SPEC = ({
  '&': {
    fontFamily: 'var(--font-ui)',
    color: 'var(--text)',
    backgroundColor: 'transparent'
  },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': {
    fontFamily: 'inherit',
    lineHeight: '1.5',
    overflow: 'visible',
    // The base theme lays the scroller out as a flex row to make room for
    // gutters. Stone renders none, and that flex row was inserting a phantom
    // left indent, so the scroller is a plain block instead.
    display: 'block',
    padding: '0'
  },
  '.cm-content': {
    fontFamily: 'inherit',
    padding: '0',
    marginLeft: '0',
    caretColor: 'var(--text)',
    minHeight: 'auto',
    minWidth: '100%'
  },
  '.cm-line': { padding: '3px 0' },
  '.cm-gutters': { display: 'none' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--text)', borderLeftWidth: '1.5px' },
  '.cm-placeholder': { color: 'var(--text-ghost)' },
  // Was a literal `rgba(35, 131, 226, 0.2)`, the only hardcoded colour left in
  // the app — heavier than `--bg-selected` in both themes, so a selection in
  // the editor did not match a selection anywhere else in the window.
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': {
    backgroundColor: 'var(--bg-selected-strong)'
  },
  // The vim block cursor and status line are the plugin's own, and would
  // otherwise arrive in its default browser styling.
  '.cm-vim-panel': {
    fontFamily: 'var(--font-mono)',
    fontSize: '12px',
    padding: '2px 8px',
    color: 'var(--text-muted)',
    backgroundColor: 'var(--bg-surface)'
  },
  '.cm-fat-cursor': { backgroundColor: 'var(--accent) !important', color: 'var(--accent-ink) !important' },

  // The panel beside the completion list — a rendered equation, or a word
  // about a name. Here rather than in CSS because the autocomplete package
  // styles it in its own base theme, which no plain selector outranks; the
  // list next to it needs no such help and stays in `editor.css`.
  '.cm-tooltip.cm-completionInfo': {
    backgroundColor: 'var(--bg-page)',
    border: 'none',
    borderRadius: 'var(--r-md)',
    boxShadow: 'var(--shadow-md)',
    padding: 'var(--sp-2) var(--sp-3)',
    marginLeft: 'var(--sp-1)',
    maxWidth: '260px',
    fontFamily: 'var(--font-ui)',
    fontSize: 'var(--t-xs)',
    color: 'var(--text-muted)',
    // The package sets `pre-line`, which is right for a paragraph of prose and
    // wrong for KaTeX's markup, where it turns every line break in the HTML
    // into a gap inside the equation.
    whiteSpace: 'normal'
  },

  // The panels the find bar and the compare bar sit in. Styled here rather
  // than in CSS for the same reason as the rest of this object: CodeMirror's
  // own rules land at a specificity plain stylesheets cannot beat.
  '.cm-panels': {
    backgroundColor: 'var(--bg-surface)',
    color: 'var(--text)',
    border: 'none'
  },
  '.cm-panels.cm-panels-bottom': { borderTop: '1px solid var(--border-hair)' },
  '.cm-panels.cm-panels-top': { borderBottom: '1px solid var(--border-hair)' },
  '.cm-textfield': {
    height: '26px',
    padding: '0 8px',
    border: '1px solid var(--border-hair)',
    borderRadius: 'var(--r-sm)',
    backgroundColor: 'var(--bg-input)',
    color: 'var(--text)',
    fontFamily: 'var(--font-ui)',
    fontSize: 'var(--t-sm)'
  },
  '.cm-textfield:focus': {
    outline: 'none',
    borderColor: 'var(--accent)',
    boxShadow: '0 0 0 2px var(--accent-soft)'
  },
  '.cm-button': {
    height: '26px',
    padding: '0 10px',
    border: '1px solid var(--border-hair)',
    borderRadius: 'var(--r-sm)',
    backgroundImage: 'none',
    backgroundColor: 'transparent',
    color: 'var(--text)',
    fontFamily: 'var(--font-ui)',
    fontSize: 'var(--t-sm)',
    cursor: 'pointer'
  },
  '.cm-button:hover': { backgroundColor: 'var(--bg-hover)' },
  '.cm-button:active': { backgroundImage: 'none', backgroundColor: 'var(--bg-active)' },
  '.cm-searchMatch': { backgroundColor: 'var(--wash-yellow)' },
  '.cm-searchMatch.cm-searchMatch-selected': { backgroundColor: 'var(--accent-soft)' }
}) satisfies Parameters<typeof EditorView.theme>[0]

/**
 * Code-block syntax colours.
 *
 * These used to name `--iris`, `--jade` and `--citrine`, none of which exist in
 * the token sheet — so every rule was an invalid `color` declaration the browser
 * dropped, and fenced code rendered in flat body text. They come from the
 * `--code-*` ramp now, and cover the tags a mixed vault actually hits rather
 * than the handful the first pass listed.
 */
export const codeHighlight = HighlightStyle.define([
  { tag: [tags.keyword, tags.moduleKeyword, tags.controlKeyword], color: 'var(--code-keyword)' },
  {
    tag: [tags.string, tags.special(tags.string), tags.regexp, tags.escape],
    color: 'var(--code-string)'
  },
  { tag: [tags.number, tags.bool, tags.null, tags.atom], color: 'var(--code-number)' },
  { tag: [tags.comment, tags.lineComment, tags.blockComment, tags.docComment], color: 'var(--code-comment)', fontStyle: 'italic' },
  {
    tag: [tags.function(tags.variableName), tags.function(tags.propertyName), tags.definition(tags.variableName), tags.macroName],
    color: 'var(--code-function)'
  },
  {
    tag: [tags.typeName, tags.className, tags.namespace, tags.standard(tags.typeName), tags.definition(tags.typeName)],
    color: 'var(--code-type)'
  },
  { tag: [tags.propertyName, tags.attributeName], color: 'var(--code-property)' },
  { tag: [tags.variableName, tags.labelName], color: 'var(--code-variable)' },
  { tag: [tags.operator, tags.punctuation, tags.separator, tags.bracket, tags.derefOperator], color: 'var(--code-operator)' },
  { tag: [tags.tagName, tags.angleBracket], color: 'var(--code-keyword)' },
  { tag: tags.self, color: 'var(--code-keyword)', fontStyle: 'italic' },
  { tag: [tags.meta, tags.processingInstruction], color: 'var(--code-comment)' },
  { tag: tags.link, color: 'var(--link)', textDecoration: 'underline' },
  { tag: tags.invalid, color: 'var(--code-invalid)' }
])

/** Accept a note suggestion with the link closed and the caret past it; see `lib/link-complete`. */
/** A paste's HTML written as markdown over the selection once it is converted; its plain text when that fails. */
async function pasteMarkdown(view: EditorView, html: string, text: string): Promise<void> {
  const markdown = await window.stone.paste.markdown(html).catch(() => text)
  view.dispatch({ ...view.state.replaceSelection(markdown || text), userEvent: 'input.paste', scrollIntoView: true })
}

function applyLink(view: EditorView, name: string, from: number, to: number): void {
  const { insert, caret } = linkInsertion(name, view.state.sliceDoc(to, to + 2))
  view.dispatch({
    ...insertCompletionText(view.state, insert, from, to),
    selection: EditorSelection.cursor(from + caret)
  })
}

function toggleTaskAtCursor(view: EditorView): boolean {
  const { state } = view
  // In a code block a task is broken code; the key falls through to a new line below, as in VS Code.
  if (!inProse(state, state.selection.main.head)) return false
  const line = state.doc.lineAt(state.selection.main.head)

  if (!isTaskLine(line.text)) {
    // Turn a plain line into a task rather than doing nothing; in a quote, after its `>` marks (decision 491).
    const indent = /^(?:[ \t]*>[ \t]?)*[ \t]*/.exec(line.text)?.[0] ?? ''
    const body = line.text.slice(indent.length).replace(/^[-*+]\s+/, '')
    view.dispatch({
      changes: { from: line.from, to: line.to, insert: `${indent}- [ ] ${body}` },
      selection: { anchor: line.from + indent.length + 6 + body.length }
    })
    return true
  }

  const task = parseTaskLine(line.text, '', 0)
  if (!task) return false
  const head = state.selection.main.head
  view.dispatch({
    changes: {
      from: line.from,
      to: line.to,
      insert: linesWithStatus(line.text, cycleStatus(task.status)).join('\n')
    },
    selection: { anchor: Math.min(head, line.from + line.text.length) }
  })
  return true
}

/** Collapse or expand the section the caret sits in. */
function toggleFoldAtCursor(view: EditorView): boolean {
  const line = view.state.doc.lineAt(view.state.selection.main.head)
  if (!isFoldable(view.state, line.number)) return false
  view.dispatch({ effects: toggleFold.of(line.number) })
  return true
}

/**
 * Per-note editor state, kept across tab switches.
 *
 * Bounded and ordered by last use: a long session touches more notes than are
 * worth holding whole documents for, and the ones you left ten notes ago are
 * the ones you are least likely to return to.
 */
const MAX_REMEMBERED = 24
const docStates = new Map<string, EditorState>()
const topLines = new Map<string, number>()

/**
 * A web address, in the browser. A link to a library document is a local path, which `openExternal`
 * refuses by design. Those go to the library's own opener, which is checked against the watched folders in
 * main.
 */
function openUrl(url: string): void {
  if (url.startsWith('file://')) {
    void window.stone.library.openExternally(filePathOf(url))
    return
  }
  openOutside(url)
}

/** Where a markdown link in the note at `from` goes, read the same for following it and for its card (decision 596). */
function hrefGoal(href: string, from: string): LinkGoal | null {
  const notes = useStone.getState().notes
  const isNote = (relPath: string): boolean => notes.some((n) => n.relPath.toLowerCase() === relPath.toLowerCase())
  return markdownLinkGoal(href, from, isNote)
}

/** An address for another program to open. One main refused was refused without a word (decision 377). */
function openOutside(url: string): void {
  window.stone.shell.openExternal(url).catch((err: Error) => useStone.getState().toast(err.message, 'error'))
}

function rememberDoc(key: string, state: EditorState, topLine: number): void {
  docStates.delete(key)
  docStates.set(key, state)
  topLines.set(key, topLine)
  while (docStates.size > MAX_REMEMBERED) {
    const oldest = docStates.keys().next().value as string | undefined
    if (oldest === undefined) break
    docStates.delete(oldest)
    topLines.delete(oldest)
  }
}

// A note moved while closed is resumed under its new path, as an open one is through `earlierPath` (decision 169).
onNotesMoved((_move, moved) => {
  for (const [key, state] of [...docStates]) {
    const to = moved(key)
    if (to === key) continue
    docStates.delete(key)
    docStates.set(to, state)
    const line = topLines.get(key)
    topLines.delete(key)
    if (line !== undefined) topLines.set(to, line)
  }
})

/** Drop a note's remembered state — it was renamed, deleted, or changed on disk. */
export function forgetDoc(key: string): void {
  docStates.delete(key)
  topLines.delete(key)
}

export interface EditorProps {
  value: string
  onChange: (next: string) => void
  /** Changes identity when a different note loads, forcing a full doc reset. */
  docKey: string
  /** The tab showing the note, whose place in it is kept apart from other tabs' (decision 626). */
  tabId: string
  notes: NoteMeta[]
  tags: { tag: string; count: number }[]
  onOpenWikilink: (target: string, how?: LinkOpen) => void
  onSelectTag: (tag: string) => void
  /** Fetch a note's body for an `![[embed]]`. */
  loadEmbed?: (
    target: string
  ) => Promise<{ title: string; body: string; missing?: boolean } | null>
  attachmentsFolder?: string
  vimMode?: boolean
  spellcheck?: boolean
  wordWrap?: boolean
  /** Drives CodeMirror's own `dark` flag, which its base theme keys off. */
  dark?: boolean
  fontSize?: number
  /** Scroll to this line once after the document loads. */
  revealLine?: number | null
  /** The words on that line to select with it, from a search hit. */
  revealMatch?: LineMatch | null
  onRevealed?: () => void
  /** Opened rather than shown again in its open tab, so it starts at its top (decision 611). */
  freshOpen?: boolean
  onOpenedFresh?: () => void
  onHoverLink?: (target: string, rect: DOMRect) => void
  onHoverEnd?: () => void
  /** Shown but not changed, as a note not saved as UTF-8 is until converted (decision 481). */
  readOnly?: boolean
}

export function Editor({
  value,
  onChange,
  docKey,
  tabId,
  notes,
  tags: vaultTags,
  onOpenWikilink,
  onSelectTag,
  loadEmbed,
  attachmentsFolder = 'Attachments',
  vimMode = false,
  spellcheck = true,
  wordWrap = true,
  dark = true,
  fontSize = 16,
  revealLine = null,
  revealMatch = null,
  onRevealed,
  freshOpen = false,
  onOpenedFresh,
  onHoverLink,
  onHoverEnd,
  readOnly = false
}: EditorProps) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const emitted = useRef(value)

  // The update listener is baked into `extensions`, which only rebuilds when the
  // editor itself must change shape. Reading the callback from a ref keeps a
  // note switch from writing the new note's text to the old note's path.
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  const wrapping = useMemo(() => new Compartment(), [])
  const wordWrapRef = useRef(wordWrap)
  wordWrapRef.current = wordWrap
  useEffect(() => {
    view.current?.dispatch({ effects: wrapping.reconfigure(wrapLines(wordWrap)) })
  }, [wordWrap, wrapping])

  const locking = useMemo(() => new Compartment(), [])
  const readOnlyRef = useRef(readOnly)
  readOnlyRef.current = readOnly
  useEffect(() => {
    view.current?.dispatch({ effects: locking.reconfigure(EditorState.readOnly.of(readOnly)) })
  }, [readOnly, locking])

  // Which note this view is showing, for the player to follow. In a ref like
  // the rest: `extensions` is deliberately not rebuilt when the note changes.
  const docKeyRef = useRef(docKey)
  docKeyRef.current = docKey
  const freshOpenRef = useRef({ freshOpen, onOpenedFresh })
  freshOpenRef.current = { freshOpen, onOpenedFresh }
  // Whether the view taken down for a new docKey had the keys. A note renamed or moved while typed in is rebuilt
  // under its new path, and the keys were dropped with the old view, so what was typed next was lost (decision 615).
  const keysToNext = useRef(false)

  // Kept in refs so completion sources see fresh data without rebuilding the view.
  const notesRef = useRef(notes)
  const tagsRef = useRef(vaultTags)
  notesRef.current = notes
  tagsRef.current = vaultTags

  const handlers = useRef({
    onOpenWikilink,
    onSelectTag,
    loadEmbed,
    attachmentsFolder,
    onHoverLink,
    onHoverEnd
  })
  handlers.current = {
    onOpenWikilink,
    onSelectTag,
    loadEmbed,
    attachmentsFolder,
    onHoverLink,
    onHoverEnd
  }

  const extensions = useMemo<Extension[]>(() => {
    // Per view, which is what making it inside the memo gets us.
    const release = tabRelease()

    const wikilinkSource = (context: CompletionContext): CompletionResult | null => {
      // Prose only. `[[` is a nested index in half the languages Stone runs, and
      // a menu of note titles over `grid[[i]]` is noise — see `intellisense`.
      if (!inProse(context.state, context.pos)) return null
      const match = context.matchBefore(/!?\[\[[^\]]*/)
      if (!match) return null
      const opening = context.state.sliceDoc(match.from, match.to).indexOf('[[')
      const inner = context.state.sliceDoc(match.from + opening + 2, match.to)
      if (inner.includes('#') || inner.includes('|')) return sectionSource(inner, match.from + opening + 2, context)
      return {
        from: match.from + opening + 2,
        options: notesRef.current.slice(0, 400).map((note) => ({
          label: note.title,
          detail: noteStem(note.relPath),
          type: 'text',
          // The heading is what is shown and searched; the link names the note picked (decision 205).
          apply: (view: EditorView, _picked: Completion, from: number, to: number) =>
            applyLink(view, linkNameFor(note, notesRef.current), from, to)
        })),
        validFor: /^[^\]#|]*$/
      }
    }

    /** After `[[Note#`, the note's headings; after `#^`, its blocks (third audit, editor 14). */
    const sectionSource = (inner: string, innerFrom: number, context: CompletionContext): CompletionResult | null => {
      const typed = linkSectionTyped(inner)
      if (!typed) return null
      const notes = notesRef.current
      const relPath = typed.name ? resolveName(buildLinkIndex(notes), typed.name) : context.state.facet(notePathFacet)
      const note = notes.find((one) => one.relPath === relPath)
      if (!note) return null
      return {
        from: innerFrom + typed.at,
        options: sectionOptions(note, typed.kind).map((option, index) => ({
          label: option.label,
          detail: option.detail,
          type: 'text',
          // In the note's order, not the alphabet's.
          boost: -Math.min(index, 99),
          apply: (view: EditorView, _picked: Completion, from: number, to: number) =>
            applyLink(view, option.insert, from, to)
        })),
        validFor: typed.kind === 'block' ? /^[\w-]*$/ : /^[^\]#|^]*$/
      }
    }

    /**
     * `:tada:` → 🎉.
     *
     * The shortcode is a way of typing an emoji without leaving the keyboard,
     * not a way of storing one: what lands in the file is the character. Only
     * fires on a colon that starts a word, so a time, a YAML key or a `::` in a
     * snippet never opens it, and a single letter is required before it lists
     * anything — an empty `:` would otherwise pop a menu over every clock.
     */
    const emojiSource = (context: CompletionContext): CompletionResult | null => {
      if (!inProse(context.state, context.pos)) return null
      const match = context.matchBefore(/(?:^|\s):[a-z0-9_+-]+/)
      if (!match) return null
      const raw = context.state.sliceDoc(match.from, match.to)
      const at = raw.indexOf(':')
      const query = raw.slice(at + 1)
      if (query.length < 1) return null

      const hits = findEmoji(query).slice(0, 30)
      if (hits.length === 0) return null
      return {
        from: match.from + at,
        to: match.to,
        options: hits.map((emoji) => ({
          label: `${emoji.char}  :${emoji.name}:`,
          apply: emoji.char,
          type: 'text'
        })),
        filter: false
      }
    }

    const tagSource = (context: CompletionContext): CompletionResult | null => {
      // `#` opens a comment in half a dozen of the languages a fence can hold,
      // and a preprocessor directive in the rest.
      if (!inProse(context.state, context.pos)) return null
      const line = context.state.doc.lineAt(context.pos)
      // In a `[[link` a `#` starts a heading, which the link's own list offers (third audit, editor 14).
      if (insideOpenLink(line.text.slice(0, context.pos - line.from))) return null
      const at = tagBeingTyped(line.text.slice(0, context.pos - line.from))
      if (at === null) return null
      return {
        from: line.from + at,
        options: tagsRef.current.map((t) => ({
          label: t.tag,
          detail: String(t.count),
          type: 'keyword'
        })),
        validFor: new RegExp(`^[${TAG_CHARS}]*$`, 'u')
      }
    }

    /**
     * Paste and drop of files. An image on the clipboard is written into the
     * vault's attachments folder and linked, which is the single biggest
     * difference between a notes app you can live in and one you cannot.
     */
    const insertFiles = async (view_: EditorView, files: File[], at: number): Promise<void> => {
      const snippets: string[] = []
      const failed: string[] = []
      let lastError: unknown = null
      for (const file of files) {
        const name = file.name || 'pasted.png'
        try {
          const buffer = new Uint8Array(await file.arrayBuffer())
          const saved = await window.stone.attachments.save(buffer, name)
          snippets.push(saved.markdown)
        } catch (err) {
          // Console-only used to mean the user pasted a screenshot, nothing
          // appeared, and nothing said why — in the one interaction the comment
          // above calls the difference between an app you can live in and one
          // you cannot.
          console.error('[stone] attachment failed', err)
          lastError = err
          failed.push(name)
        }
      }
      if (failed.length > 0) useStone.getState().toast(notSavedMessage(failed, files.length, lastError), 'error')
      if (snippets.length === 0) return

      // An embed is a figure, and a figure needs its own line. Dropped into the
      // middle of a sentence it would otherwise render inline at thumbnail size
      // — or, worse, cut the sentence in half at the exact pixel the pointer
      // was over. The same spacing rules every other inserted block uses put it
      // under the line instead, with one blank line either side.
      const { at: pos, insert } = blockInsertion(view_.state, snippets.join('\n\n'), at)

      view_.dispatch({
        changes: { from: pos, to: pos, insert },
        selection: EditorSelection.cursor(pos + insert.length),
        scrollIntoView: true
      })
      view_.focus()
    }

    /**
     * Whether a drag is carrying files.
     *
     * Dragging text inside the note also fires these events, and lighting the
     * whole editor up for a word being moved four characters would be noise.
     */
    const carriesFiles = (event: DragEvent): boolean =>
      Boolean(event.dataTransfer?.types.includes('Files'))

    /**
     * `dragenter`/`dragleave` fire for every element the pointer crosses, so a
     * drag moving over the text is a stream of leaves and enters. Counting them
     * is what keeps the highlight steady instead of flickering line by line.
     */
    let dragDepth = 0
    const setDropping = (view_: EditorView, on: boolean): void => {
      dragDepth = on ? dragDepth : 0
      view_.dom.classList.toggle('cm-dropping', on)
    }

    const fileHandlers = EditorView.domEventHandlers({
      paste(event, view_) {
        const items = [...(event.clipboardData?.items ?? [])]
        const files = items
          .filter((item) => item.kind === 'file')
          .map((item) => item.getAsFile())
          .filter((f): f is File => Boolean(f))

        if (files.length === 0) {
          // A URL pasted over selected text links the text rather than
          // replacing it. Anything else falls through to a normal paste.
          const text = event.clipboardData?.getData('text/plain') ?? ''
          if (linkPastedUrl(view_, text)) {
            event.preventDefault()
            return true
          }
          // Formatted text comes in as markdown, as Obsidian's paste does; ⇧⌘V, Paste and Match Style, hands over the
          // plain text alone (third audit, editor 15). In code it is plain text.
          const html = event.clipboardData?.getData('text/html') ?? ''
          if (!htmlWorthConverting(html) || !inProse(view_.state, view_.state.selection.main.head)) return false
          event.preventDefault()
          void pasteMarkdown(view_, html, text)
          return true
        }

        event.preventDefault()
        void insertFiles(view_, files, view_.state.selection.main.head)
        return true
      },

      drop(event, view_) {
        setDropping(view_, false)
        const files = [...(event.dataTransfer?.files ?? [])]
        if (files.length === 0) return false
        event.preventDefault()
        // Where the pointer let go, falling back to the end of the note rather
        // than the caret: a drop aimed below the last line should land there.
        const pos = view_.posAtCoords({ x: event.clientX, y: event.clientY })
        void insertFiles(view_, files, pos ?? view_.state.doc.length)
        return true
      },

      dragenter(event, view_) {
        if (!carriesFiles(event)) return false
        dragDepth++
        setDropping(view_, true)
        return false
      },

      dragleave(event, view_) {
        if (!carriesFiles(event)) return false
        dragDepth = Math.max(0, dragDepth - 1)
        if (dragDepth === 0) setDropping(view_, false)
        return false
      },

      dragover(event, view_) {
        if (!carriesFiles(event)) return false
        // Saying "copy" is what turns the cursor from a no-entry sign into a
        // plus, which is the only feedback the OS gives before the drop.
        event.preventDefault()
        if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
        if (!view_.dom.classList.contains('cm-dropping')) setDropping(view_, true)
        return false
      }
    })

    return [
      // Vim has to come first so its keymap outranks the defaults.
      ...(vimMode ? [vim({ status: true })] : []),
      makeStoneTheme(dark),
      EditorView.theme({ '&': { fontSize: `${fontSize}px` } }),
      history(),
      wordUndo,
      drawSelection(),
      ...multipleCursors(),
      codeBlockIndent(),
      codeLineNumbers,
      stickyScroll,
      overviewRuler,
      indentOnInput(),
      bracketMatching(),
      closeBrackets(),
      pairEditing(),
      noteProblemMarks(),
      comparisonSlot(),
      gitMarks(),
      closeComments(),
      autocompletion({
        override: [
          slashMenu,
          wikilinkSource,
          tagSource,
          emojiSource,
          latexComplete,
          lspComplete,
          codeComplete,
          blockComplete,
          snippetSource
        ],
        icons: false,
        closeOnBlur: true
      }),
      markdown({
        base: markdownLanguage,
        codeLanguages: fenceHighlighter,
        addKeymap: false,
        // Setext headings (`Heading` underlined with `===`/`---`) reclassify the
        // paragraph above the moment the underline is typed. A `-` on a fresh
        // line under a paragraph is briefly a Setext underline until the next
        // keystroke disambiguates it — a horizontal rule, a list item, a table
        // separator — so the paragraph above flickers up to heading size and
        // back on every one of those. ATX headings (`#`) are unaffected.
        extensions: [conflictMarkers, { remove: ['SetextHeading'] }]
      }),
      syntaxHighlighting(codeHighlight),
      codeBlockGuides,
      languageServerFeatures,
      languageServerActions,
      findBar(),
      debuggerMarks,
      // A compartment, so Alt+Z changes it in place; rebuilding the editor would take focus from the note.
      wrapping.of(wrapLines(wordWrapRef.current)),
      locking.of(EditorState.readOnly.of(readOnlyRef.current)),
      EditorView.contentAttributes.of({ spellcheck: spellcheck ? 'true' : 'false' }),
      placeholder('Type / for blocks, [[ to link a note, # for a tag, and ⌘⏎ to make a task.'),
      livePreview({
        onOpenWikilink: (target, how) => handlers.current.onOpenWikilink(target, how),
        onOpenUrl: openUrl,
        onOpenHref: (href, how) => {
          const goal = hrefGoal(href, docKeyRef.current)
          const fail = (message: string): void => useStone.getState().toast(message, 'error')
          const folder = handlers.current.attachmentsFolder ?? 'Attachments'
          if (goal?.kind === 'web') openUrl(goal.url)
          else if (goal?.kind === 'file' && isBoardName(goal.path)) void openBoardNamed(goal.path, fail)
          else if (goal?.kind === 'file') void openVaultFile(goal.path, folder, fail)
          else if (goal) handlers.current.onOpenWikilink(goal.target, how)
        },
        onSelectTag: (tag) => handlers.current.onSelectTag(tag),
        loadEmbed: (target) => handlers.current.loadEmbed?.(target) ?? Promise.resolve(null),
        // An embedded file, opened from its own card. A web address goes to the
        // browser; anything else is a path in the vault, and only main can turn
        // that into something the OS will launch.
        onOpenAsset: (target, from) => {
          if (isExternalUrl(target)) {
            openOutside(target)
            return
          }
          const place = assetPlace(target, handlers.current.attachmentsFolder ?? 'Attachments', from)
          void window.stone.attachments
            .open(place.path, place.byName, place.orElse)
            .catch((err: Error) => useStone.getState().toast(err.message, 'error'))
        },
        attachmentsFolder: () => handlers.current.attachmentsFolder ?? 'Attachments',
        onHoverLink: (target, rect) => handlers.current.onHoverLink?.(target, rect),
        onHoverHref: (href, rect) => {
          const goal = hrefGoal(href, docKeyRef.current)
          if (goal?.kind === 'note') handlers.current.onHoverLink?.(goal.target, rect)
        },
        onHoverEnd: () => handlers.current.onHoverEnd?.()
      }),
      selectionToolbar(),
      trackFocus,
      widgetHeights,
      fontMetrics,
      ...blockHandles(),
      fileHandlers,
      release.extension,
      keymap.of(leftToApp([
        { key: 'Mod-b', run: (v) => wrapSelection(v, '**') },
        { key: 'Mod-i', run: (v) => wrapSelection(v, '*') },
        // Markdown has no underline, so this writes the `<u>` tag the exporter
        // and every other renderer already understand.
        { key: 'Mod-u', run: (v) => wrapSelection(v, '<u>') },
        // Not Mod-Shift-h, which already collapses the section below.
        { key: 'Mod-Shift-m', run: (v) => wrapSelection(v, '==') },
        // No key makes a link: Mod-k is the command palette, and Mod-Shift-k
        // deletes the line, as in VS Code. The toolbar and palette make links.
        ...vscodeLineKeys,
        { key: 'Mod-`', run: (v) => wrapSelection(v, '`') },
        // E for equation. Mod-m is the highlight key's neighbour and Mod-Shift-m
        // is already taken by it.
        { key: 'Mod-Shift-e', run: insertMath },
        { key: 'Mod-Enter', run: toggleTaskAtCursor },
        { key: 'Mod-Shift-h', run: toggleFoldAtCursor },
        // The list keys everything else has: 8 is the bullet on most layouts,
        // and it is what ProseMirror, Notion and Google Docs all chose.
        { key: 'Mod-Shift-8', run: (v) => setBlockKind(v, 'bullet') },
        // An outline moves by subtrees. These fall through to the stock
        // "move line" when the caret is not in a list, so the key keeps its
        // ordinary meaning in prose.
        { key: 'Alt-ArrowUp', run: moveListItemUp },
        { key: 'Alt-ArrowDown', run: moveListItemDown },
        // Above the list keys: Enter belongs to the open completion menu first.
        ...completionKeymap,
        // Tab accepts too, as in VS Code, before it can indent or leave the editor.
        { key: 'Tab', run: acceptCompletion },
        // A list keeps itself going. Stone's own task handling runs first, then
        // its ending of an empty item, then the markdown package's for plain
        // bullets, numbers and quotes, and all fall through to a plain newline
        // when the caret is not in a list. Shift-Enter never reaches them, so it
        // stays the way to break a line inside an item.
        { key: 'Enter', run: continueTask },
        { key: 'Enter', run: endEmptyItem },
        { key: 'Enter', run: insertNewlineContinueMarkup },
        { key: 'Backspace', run: removeListMarkup },
        { key: 'Backspace', run: deleteMarkupBackward },
        ...searchKeymap,
        ...historyKeymap,
        ...defaultKeymap,
        // Tab indents, which makes the editor a keyboard trap in the strict
        // sense: focus goes in and Tab never brings it out. Escape releases the
        // Tab straight after it, so that Tab moves focus the way it does
        // everywhere else.
        release.escape,
        {
          key: 'Tab',
          run: (v) => {
            if (release.takeRelease()) return false
            // In a list, Tab nests; at a caret in prose it moves the text on to
            // the next stop; a selection and code still indent.
            return indentListItem(v) || proseTab(v) || indentWithTab.run!(v)
          },
          shift: (v) => outdentListItem(v) || indentWithTab.shift!(v)
        }
      ], IS_MAC)),
      EditorView.updateListener.of((update) => {
        // Where the caret is goes to the store on every selection change, so
        // the Code panel can follow it. It is a no-op when the line has not
        // changed, which is most keystrokes.
        if (update.selectionSet || update.docChanged) {
          const path = update.state.facet(notePathFacet)
          const line = update.state.doc.lineAt(update.state.selection.main.head).number
          if (path) useStone.getState().setCaret(path, line)
        }
        if ((update.selectionSet || update.docChanged || update.focusChanged) && update.view === activeEditor()) {
          const path = update.state.facet(notePathFacet)
          if (path) publishCursor(path, update.state)
        }

        if (!update.docChanged) return
        const next = update.state.doc.toString()
        emitted.current = next
        // Text shown from the store is the store's already; handed back, a reload
        // from disk marked the note unsaved and wrote it again (decision 130).
        if (isEdit(update.transactions)) onChangeRef.current(next)
      })
    ]
    // Callbacks and vault data are read through refs, so this only needs to
    // rebuild when the editor's own configuration changes; rebuilding on every
    // render would drop focus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vimMode, spellcheck, dark, fontSize])

  useEffect(() => {
    if (!host.current) return

    // A note you come back to should be where you left it. The view used to be
    // destroyed and rebuilt on every tab switch, which threw away the undo
    // history, the selection, the scroll offset and every fold — and then
    // the caret was parked at the top for good measure.
    // The note's path is state, not configuration: the view is rebuilt when it
    // changes anyway, and a run needs it both for its working directory and to
    // keep one note's output off another note's blocks.
    const config = [extensions, notePathFacet.of(docKey)]
    // Opened afresh, a note keeps its history but starts at its top, its caret on its opening line; only a tab shown
    // again comes back where it was (decision 611).
    const { freshOpen: fresh, onOpenedFresh: opened } = freshOpenRef.current
    const placeKey = tabPlaceKey(tabId, docKey)
    const ownLine = tabTopLines.get(placeKey)
    // A tab showing the note for the first time while another split shows it, as a new split of it does, starts at
    // that split's caret and the line at its top, as VS Code's Split Editor does: the note's remembered state is
    // where an editor for it last closed, which that split may have long left (decision 626).
    const beside = ownLine === null && !fresh ? editorFor(docKey) : null
    // An open note this window just moved left its state under its old path as its editor closed (decision 169).
    const remembered = beside?.state ?? docStates.get(docKey) ?? docStates.get(earlierPath(docKey) ?? '')
    const kept = resumable(remembered, value, config)
    const resumed = kept && fresh ? kept.update({ selection: { anchor: openingCaret(value, docKey) } }).state : kept

    const instance = new EditorView({
      state:
        resumed ??
        EditorState.create({
          doc: value,
          extensions: config,
          selection: { anchor: openingCaret(value, docKey) }
        }),
      parent: host.current
    })

    view.current = instance
    emitted.current = value
    // The page scrolls, not the editor, and the page stays from one note to the
    // next, so a note that is not resumed starts at the top rather than where the
    // last one was left.
    const scroller = pageScroller(instance)
    const besideLine = beside && resumed ? firstLineInSight(beside) : null
    const line = resumed && !fresh ? (besideLine ?? ownLine ?? topLines.get(docKey)) : undefined
    // Brought back by the line that was at the top, which the editor scrolls to and draws. A scroll by pixels, made
    // before the lines above were measured, came back lines off, and a far one left none drawn (decision 626).
    const backTo = EditorView.scrollIntoView(line ?? 0, { y: 'start', yMargin: 0 })
    if (line) requestAnimationFrame(() => instance.dispatch({ effects: backTo }))
    else scroller.scrollTop = 0
    if (fresh) opened?.()
    if (keysToNext.current) instance.focus()
    keysToNext.current = false
    // Claude's insertions go to the last editor focused; a note that has just
    // opened has not been clicked yet, so claim it now and let focus correct it.
    setActiveEditor(instance)
    publishCursor(docKey, instance.state)
    // And by name, for an answer that arrives long after the note it belongs to
    // stopped being the one on screen.
    registerEditor(docKey, instance)

    return () => {
      // Keep the state so the next visit resumes rather than restarts. Bounded,
      // because a long session opens more notes than anyone needs remembered.
      const topLine = firstLineInSight(instance)
      rememberDoc(docKey, instance.state, topLine)
      tabTopLines.keep(placeKey, topLine)
      keysToNext.current = instance.hasFocus
      clearActiveEditor(instance)
      unregisterEditor(docKey, instance)
      instance.destroy()
      view.current = null
    }
    // A new docKey means a different note, and a new tab a different place in it: rebuild rather than diff.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docKey, extensions, tabId])

  // Reflect changes that came from outside the editor (disk, or another view).
  useEffect(() => {
    const instance = view.current
    if (!instance) return
    if (value === emitted.current) return
    const change = mirrorChange(instance.state.doc.toString(), value)
    if (change) instance.dispatch({ changes: change, annotations: fromStore.of(true) })
    emitted.current = value
  }, [value])

  // A `[[Note#Heading]]` jump or a search hit lands here: put the caret on the line, or select what the search
  // matched on it, and centre it.
  useEffect(() => {
    const instance = view.current
    if (!instance || revealLine === null) return
    const { anchor, head } = revealRange(instance.state.doc, revealLine, revealMatch)
    instance.dispatch({
      selection: EditorSelection.single(anchor, head),
      effects: EditorView.scrollIntoView(anchor, { y: 'center' })
    })
    instance.focus()
    onRevealed?.()
    // onRevealed is stable via the store.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealLine, docKey])

  return <div ref={host} className="cm-host" data-doc-key={docKey} />
}
