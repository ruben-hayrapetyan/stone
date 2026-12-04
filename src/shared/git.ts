/**
 * Where a repository stands, read from `git status --porcelain=v2 --branch -z`
 * (PROGRESS.md decision 98). Only the `# branch.*` headers are read: Stone
 * shows the branch and how far it is from its upstream, not the files.
 */

export interface BranchState {
  /** The branch checked out; null when the head is detached. */
  head: string | null
  /** The commit checked out; null before the first commit. */
  commit: string | null
  upstream: string | null
  /** Commits here and not upstream, and the other way round. */
  ahead: number
  behind: number
}

export function parseBranch(output: string): BranchState {
  const state: BranchState = { head: null, commit: null, upstream: null, ahead: 0, behind: 0 }
  for (const entry of output.split('\u0000')) {
    const header = /^# branch\.(\w+) (.*)$/.exec(entry)
    if (!header) continue
    const [, key, value] = header
    if (key === 'oid') state.commit = value === '(initial)' ? null : value
    else if (key === 'head') state.head = value === '(detached)' ? null : value
    else if (key === 'upstream') state.upstream = value
    else if (key === 'ab') {
      const counts = /^\+(\d+) -(\d+)$/.exec(value)
      if (counts) {
        state.ahead = Number(counts[1])
        state.behind = Number(counts[2])
      }
    }
  }
  return state
}

/** "main ↑1 ↓4", as VS Code's status bar puts it; the short commit when no branch is checked out. */
export function branchLabel(state: BranchState): string {
  const name = state.head ?? state.commit?.slice(0, 7) ?? ''
  const arrows = [state.ahead > 0 ? `↑${state.ahead}` : '', state.behind > 0 ? `↓${state.behind}` : ''].filter(Boolean)
  return [name, ...arrows].join(' ')
}
