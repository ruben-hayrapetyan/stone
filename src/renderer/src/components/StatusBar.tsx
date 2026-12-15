import { useMemo, useSyncExternalStore } from 'react'
import { isDocTarget, useStone } from '../store'
import { cursorSnapshot, subscribeCursor } from '../editor/status-feed'
import { noteSessions, subscribeSessions } from '../editor/run-code'
import { statusItems } from '../lib/status-line'
import { useWordCount } from '../lib/word-count-client'
import { countBySeverity, problemCountLabel } from '@shared/problems'
import { useVaultProblems } from './ProblemsPanel'
import { IconWarning, IconX } from '../ui/icons'
import { branchLabel } from '@shared/git'
import { allowGit, gitSnapshot, refreshGit, subscribeGit } from '../git-state'
import { NotificationsBell } from './NotificationsBell'
import { ContextMenu, useContextMenu, type MenuItem } from './ContextMenu'
import { stopGitCommand } from '../git-commands'

/**
 * VS Code's status bar: where the cursor is, how long the note is, and what is
 * on or running, along the bottom of the window.
 */
export function StatusBar() {
  const shown = useStone((s) => s.settings?.statusBar ?? false)
  const vim = useStone((s) => s.settings?.vimMode ?? false)
  const front = useStone((s) => (s.view === 'notes' ? s.activeRelPath : null))
  // A code or text file in front gives its line, but no word count and no sessions (decision 164).
  const file = front !== null && isDocTarget(front)
  const relPath = file ? null : front
  const content = useStone((s) => (relPath ? (s.docs[relPath]?.content ?? null) : null))
  const cursor = useSyncExternalStore(subscribeCursor, cursorSnapshot)
  // Sessions change outside the store; the version makes the list read again.
  const sessionsVersion = useSyncExternalStore(subscribeSessions, sessionVersion)
  // Counted only while the bar is shown: hidden, it counted a long note's words at every key all the same
  // (decision 656).
  const words = useWordCount(shown ? relPath : null, content)
  const problems = useVaultProblems()
  const counts = useMemo(() => countBySeverity(problems.flatMap((note) => note.problems)), [problems])
  const setSidePanel = useStone((s) => s.setSidePanel)

  const sessions = useMemo(
    () => (relPath ? noteSessions(relPath).map((session) => session.label) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [relPath, sessionsVersion]
  )

  // The bar stays with no note in front, for the branch, the problems and the bell (decision 164).
  if (!shown) return null

  const here = front !== null && cursor?.relPath === front ? cursor.state : null
  const main = here?.selection.main
  const line = here && main ? here.doc.lineAt(main.head) : null
  const items =
    file || content !== null
      ? statusItems({
          line: line?.number ?? null,
          column: line && main ? main.head - line.from + 1 : 1,
          selections: here?.selection.ranges.length ?? 1,
          selectedChars: here ? here.selection.ranges.reduce((sum, range) => sum + range.to - range.from, 0) : 0,
          words: file ? null : words,
          vim,
          sessions
        })
      : []

  return (
    <footer className="status-bar" aria-label="Status bar">
      <GitItem />
      <button
        type="button"
        className="status-bar__item status-bar__problems"
        aria-label={problemCountLabel(counts, ['error', 'warning'])}
        title="Show problems"
        onClick={() => setSidePanel('problems')}
      >
        <IconX size={12} /> {counts.error} <IconWarning size={12} /> {counts.warning}
      </button>
      {items.map((item) => (
        <span key={item} className="status-bar__item">
          {item}
        </span>
      ))}
      <NotificationsBell />
    </footer>
  )
}

// Taking Git away again is on the item's own menu, the nearest Stone has to VS Code's Source Control menu
// (decision 517).
const GIT_MENU: MenuItem[] = [
  { id: 'stop-git', label: 'Stop showing Git for this vault', run: () => void stopGitCommand() }
]

/** The branch, once Git is allowed for the vault's repository; until then, a button that asks. */
function GitItem() {
  const git = useSyncExternalStore(subscribeGit, gitSnapshot)
  const { menu, open, close } = useContextMenu()
  if (!git.repository) return null
  if (!git.allowed) {
    return (
      <button
        type="button"
        className="status-bar__item status-bar__git status-bar__git--off"
        title="This vault is in a Git repository. Show its branch and changed lines"
        onClick={() => void allowGit()}
      >
        Git
      </button>
    )
  }
  // Allowed, and git could not read the repository (an empty .git, say): the item says so rather than going blank
  // (decision 167).
  const shownMenu = menu && <ContextMenu state={menu} onClose={close} />
  if (!git.branch) {
    return (
      <>
        <button
          type="button"
          className="status-bar__item status-bar__git status-bar__git--failed"
          title="Git could not read this repository. Click to try again"
          onClick={() => void refreshGit()}
          onContextMenu={(event) => open(event, GIT_MENU)}
        >
          Git
        </button>
        {shownMenu}
      </>
    )
  }
  const upstream = git.branch.upstream
  return (
    <>
      <button
        type="button"
        className="status-bar__item status-bar__git"
        title={upstream ? `Tracking ${upstream}. Click to read Git again` : 'Click to read Git again'}
        onClick={() => void refreshGit()}
        onContextMenu={(event) => open(event, GIT_MENU)}
      >
        {branchLabel(git.branch)}
      </button>
      {shownMenu}
    </>
  )
}

let sessionsSeen = 0
subscribeSessions(() => {
  sessionsSeen += 1
})
const sessionVersion = (): number => sessionsSeen
