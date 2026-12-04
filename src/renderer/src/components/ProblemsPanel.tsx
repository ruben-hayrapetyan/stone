import { useMemo, useState, useSyncExternalStore } from 'react'
import { countBySeverity, problemCountLabel, SEVERITY_NAMES, type Problem, type ProblemSeverity } from '@shared/problems'
import { useStone } from '../store'
import { problemsSnapshot, subscribeProblems } from '../problems-state'

/**
 * Every problem in the vault, by note, as VS Code's Problems panel lists them
 * for a workspace. A row opens its note at the problem.
 */

export function useVaultProblems(): ReturnType<typeof problemsSnapshot> {
  return useSyncExternalStore(subscribeProblems, problemsSnapshot)
}

export function ProblemsPanel() {
  const notes = useVaultProblems()
  const titles = useStone((s) => s.notes)
  const openNote = useStone((s) => s.openNote)
  // Links to notes not written yet are information, and a vault can have many; they can be hidden.
  const [shown, setShown] = useState<Record<ProblemSeverity, boolean>>({ error: true, warning: true, info: true })

  const titleOf = useMemo(() => new Map(titles.map((n) => [n.relPath, n.title])), [titles])
  const counts = useMemo(() => countBySeverity(notes.flatMap((n) => n.problems)), [notes])
  const visible = notes
    .map((note) => ({ ...note, problems: note.problems.filter((p) => shown[p.severity]) }))
    .filter((note) => note.problems.length > 0)

  const open = (relPath: string, problem: Problem): void => void openNote(relPath, { line: problem.line, keep: true })

  return (
    <div className="problems">
      <div className="problems__filters" role="group" aria-label="Show">
        {(['error', 'warning', 'info'] as ProblemSeverity[]).map((severity) => (
          <button
            key={severity}
            type="button"
            className={`problems__filter problems__filter--${severity}`}
            aria-pressed={shown[severity]}
            onClick={() => setShown((was) => ({ ...was, [severity]: !was[severity] }))}
          >
            {problemCountLabel(counts, [severity])}
          </button>
        ))}
      </div>
      {visible.length === 0 ? (
        <p className="panel__empty">{notes.length === 0 ? 'No problems in this vault.' : 'Nothing to show with these filters.'}</p>
      ) : (
        visible.map((note) => (
          <section key={note.relPath} className="problems__note">
            <div className="problems__head">
              <b className="problems__title truncate">{titleOf.get(note.relPath) ?? note.relPath}</b>
              <span className="problems__count">{note.problems.length}</span>
            </div>
            {note.problems.map((problem, i) => (
              <button
                key={`${problem.line}:${problem.from}:${i}`}
                type="button"
                className={`problems__row problems__row--${problem.severity}`}
                onClick={() => open(note.relPath, problem)}
              >
                <span className="problems__icon" aria-label={SEVERITY_NAMES[problem.severity][0]} />
                <span className="problems__message">{problem.message}</span>
                <span className="problems__where">Ln {problem.line + 1}</span>
              </button>
            ))}
          </section>
        ))
      )}
    </div>
  )
}
