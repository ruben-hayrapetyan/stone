import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReplaceCount, SearchHit, SearchMatch } from '@shared/types'
import { noteStem } from '@shared/file-names'
import { searchSummary, wordsFirst } from '../lib/search-summary'
import { replaceInOneNote, replaceOneMatch } from '../replace-actions'
import { useStone } from '../store'
import { IconSearch, IconX } from '../ui/icons'

/**
 * Vault-wide search.
 *
 * The palette answers "take me to that note"; this answers "where does this
 * appear". That is a different job, and it needs the matching lines in context,
 * a persistent result list, and the ability to act on all of them at once.
 */

function Highlight({ text, from, to, insert }: { text: string; from: number; to: number; insert?: string }) {
  // A match past the end of a line cut short for display is shown unmarked rather than marked in the wrong place.
  if (from < 0 || to > text.length || from >= to) return <>{text}</>
  // With a replacement typed, the match shows struck through and its replacement beside it, as in VS Code.
  return (
    <>
      {text.slice(0, from)}
      {insert === undefined ? (
        <mark>{text.slice(from, to)}</mark>
      ) : (
        <>
          <del>{text.slice(from, to)}</del>
          <ins>{insert}</ins>
        </>
      )}
      {text.slice(to)}
    </>
  )
}

interface Replacing {
  /** What each match becomes, by `relPath:line`. */
  preview: Map<string, string>
  replacement: string
}

// Two matches can share a line, so the column is part of the key.
const matchKey = (relPath: string, match: SearchMatch): string => `${relPath}:${match.line}:${match.from}`

function HitRow({ hit, replacing }: { hit: SearchHit; replacing: Replacing | null }) {
  const openNote = useStone((s) => s.openNote)
  const [expanded, setExpanded] = useState(true)

  return (
    <section className="hit">
      <div className="hit__headrow">
        <button type="button" className="hit__head" onClick={() => setExpanded((v) => !v)}>
          <b className="truncate">{hit.title}</b>
          <span className="hit__path truncate">{noteStem(hit.relPath)}</span>
          {hit.count > 0 && <span className="hit__count">{hit.count}</span>}
        </button>
        {replacing && hit.matches.length > 0 && (
          <button
            type="button"
            className="btn btn--ghost btn--sm hit__replace-note"
            data-note={hit.relPath}
            onClick={() => void replaceInOneNote(hit.relPath, replacing.replacement)}
          >
            Replace in this note
          </button>
        )}
      </div>

      {expanded &&
        (hit.matches.length > 0 ? (
          hit.matches.map((match) => {
            const insert = replacing?.preview.get(matchKey(hit.relPath, match))
            return (
              <div key={matchKey(hit.relPath, match)} className="hit__linerow">
                <button
                  type="button"
                  className="hit__line"
                  onClick={() => void openNote(hit.relPath, { line: match.line, match: { from: match.from, to: match.to } })}
                >
                  <span className="hit__no">{match.line + 1}</span>
                  <span className="hit__text">
                    <Highlight text={match.text} from={match.from - match.indent} to={match.to - match.indent} insert={insert} />
                  </span>
                </button>
                {replacing && insert !== undefined && (
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm hit__replace-one"
                    data-key={matchKey(hit.relPath, match)}
                    aria-label={`Replace on line ${match.line + 1}`}
                    onClick={() => void replaceOneMatch(hit.relPath, match, replacing.replacement)}
                  >
                    Replace
                  </button>
                )}
              </div>
            )
          })
        ) : (
          <button
            type="button"
            className="hit__line"
            onClick={() => void openNote(hit.relPath)}
          >
            <span className="hit__text hit__text--muted">{hit.excerpt}</span>
          </button>
        ))}
    </section>
  )
}

/** What each shown match would become, asked of the vault so a regular expression's groups are filled in as Replace does. */
function usePreview(hits: SearchHit[], on: boolean, replacement: string): Map<string, string> {
  const query = useStone((s) => s.searchQuery)
  const options = useStone((s) => s.searchOptions)
  const [preview, setPreview] = useState<Map<string, string>>(new Map())
  useEffect(() => {
    if (!on) return
    let live = true
    const items = hits.flatMap((hit) => hit.matches.map((match) => ({ key: matchKey(hit.relPath, match), matched: match.matched })))
    void window.stone.search.previewReplace(query, replacement, options, items.map((item) => item.matched)).then((after) => {
      if (live) setPreview(new Map(items.map((item, i) => [item.key, after[i]])))
    })
    return () => {
      live = false
    }
  }, [hits, on, replacement, query, options])
  return preview
}

export function SearchView() {
  const query = useStone((s) => s.searchQuery)
  const options = useStone((s) => s.searchOptions)
  const hits = useStone((s) => s.searchHits)
  const more = useStone((s) => s.searchMore)
  const searching = useStone((s) => s.searching)
  const runSearch = useStone((s) => s.runSearch)
  const setSearchOptions = useStone((s) => s.setSearchOptions)
  const replaceAll = useStone((s) => s.replaceAll)
  const replacePlan = useStone((s) => s.replacePlan)

  const [draft, setDraft] = useState(query)
  const [replacement, setReplacement] = useState('')
  const [replacing, setReplacing] = useState(false)
  // Counted by the vault over every match, so the confirmation states what Replace them will do.
  const [plan, setPlan] = useState<ReplaceCount | null>(null)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    input.current?.focus()
  }, [])

  // A count made for another query or other options says nothing about this one.
  useEffect(() => setPlan(null), [draft, options])

  // Debounced, because every keystroke otherwise reads every note on disk.
  const asked = useRef(query)
  useEffect(() => {
    const timer = setTimeout(() => {
      asked.current = draft
      void runSearch(draft)
    }, 180)
    return () => clearTimeout(timer)
  }, [draft, runSearch])

  // A search asked for from outside, such as a tag clicked in a note, shows in the field too.
  useEffect(() => {
    if (query !== asked.current) {
      asked.current = query
      setDraft(query)
    }
  }, [query])

  // A regular expression that does not compile is said under the field, not read as finding nothing (decision 589).
  const [problem, setProblem] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    void window.stone.search
      .problem(draft, options)
      .then((said) => live && setProblem(said))
      .catch(() => live && setProblem(null))
    return () => {
      live = false
    }
  }, [draft, options])

  const preview = usePreview(hits, replacing, replacement)
  const replacingWith = replacing ? { preview, replacement } : null

  const shown = useMemo(() => wordsFirst(hits), [hits])

  return (
    <div className="searchview">
      <div className="searchview__head">
        <div className="searchview__field">
          <IconSearch size={14} />
          <input
            ref={input}
            className="searchview__input"
            placeholder="Search the vault — try path: tag: file: or turn on regex"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            aria-label="Search the vault"
          />
          {draft && (
            <button
              type="button"
              className="btn btn--ghost btn--sm btn--icon"
              aria-label="Clear"
              onClick={() => setDraft('')}
            >
              <IconX size={12} />
            </button>
          )}
        </div>

        <div className="searchview__flags">
          <button
            type="button"
            className="filterbtn"
            aria-pressed={options.caseSensitive}
            data-tip="Match case"
            onClick={() => setSearchOptions({ caseSensitive: !options.caseSensitive })}
          >
            Aa
          </button>
          <button
            type="button"
            className="filterbtn"
            aria-pressed={options.wholeWord}
            data-tip="Whole words only"
            onClick={() => setSearchOptions({ wholeWord: !options.wholeWord })}
          >
            ab|
          </button>
          <button
            type="button"
            className="filterbtn"
            aria-pressed={options.regex}
            data-tip="Regular expression"
            onClick={() => setSearchOptions({ regex: !options.regex })}
          >
            .*
          </button>
          <button
            type="button"
            className="filterbtn"
            aria-pressed={replacing}
            data-tip="Replace across the vault"
            onClick={() => setReplacing((v) => !v)}
          >
            Replace
          </button>
        </div>
      </div>

      {replacing && (
        <div className="searchview__replace">
          <input
            className="field"
            placeholder="Replace with…"
            value={replacement}
            onChange={(e) => {
              setReplacement(e.target.value)
              setPlan(null)
            }}
          />
          {plan ? (
            <>
              <span className="searchview__warn">
                Rewrites {plan.replacements} match{plan.replacements === 1 ? '' : 'es'} in {plan.notes} note
                {plan.notes === 1 ? '' : 's'}.
              </span>
              <button
                type="button"
                className="btn btn--danger btn--sm"
                disabled={plan.replacements === 0}
                onClick={() => {
                  void replaceAll(replacement)
                  setPlan(null)
                }}
              >
                Replace them
              </button>
              <button type="button" className="btn btn--sm" onClick={() => setPlan(null)}>
                Cancel
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn btn--sm"
              // Off while a search runs, as its rows are the last search's until it lists its own.
              disabled={!draft || searching || hits.length === 0}
              onClick={() => void replacePlan(replacement).then(setPlan)}
            >
              Replace all
            </button>
          )}
        </div>
      )}

      {problem && (
        <p className="searchview__problem" role="alert">
          {problem}
        </p>
      )}

      <div className="searchview__meta">
        {problem
          ? null
          : searching
            ? 'Searching…'
            : draft
              ? searchSummary(hits, more)
              : 'Results appear as you type.'}
      </div>

      <div className="searchview__list">
        {!searching && !problem && draft && hits.length === 0 && (
          <div className="empty">
            <div className="empty__inner">
              <p className="empty__title">Nothing found</p>
              <p className="empty__body">
                Operators narrow a search: <code>tag:project</code>, <code>path:Journal</code>,{' '}
                <code>file:review</code>. They combine with the words you type.
              </p>
            </div>
          </div>
        )}
        {shown.map((hit) => (
          <HitRow key={hit.relPath} hit={hit} replacing={replacingWith} />
        ))}
      </div>
    </div>
  )
}
