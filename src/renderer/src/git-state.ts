import type { BranchState } from '@shared/git'
import { useStone } from './store'

/**
 * Where the vault's Git repository stands (PROGRESS.md decision 98), kept
 * outside the store like the problems list: read again when files change,
 * when the window comes back to the front, and every few seconds while it is
 * in front, since a commit made in a terminal tells Stone nothing.
 */

export interface GitView {
  /** The repository folder the vault is in, found without running git. */
  repository: string | null
  /** Whether the user has let Stone run git there. */
  allowed: boolean
  branch: BranchState | null
}

const NONE: GitView = { repository: null, allowed: false, branch: null }
const POLL_MS = 5000

let current: GitView = NONE
const listeners = new Set<() => void>()

export const gitSnapshot = (): GitView => current

export function subscribeGit(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export async function refreshGit(): Promise<void> {
  const next = await window.stone.git.state().catch(() => NONE)
  if (JSON.stringify(next) === JSON.stringify(current)) return
  current = next
  for (const listener of listeners) listener()
}

/** Asks once for this repository, saying why it asks, and remembers a yes in the app's settings. */
export async function allowGit(): Promise<void> {
  const repository = current.repository
  if (!repository || current.allowed) return
  const yes = await window.stone.dialog.confirm({
    message: 'Show this repository’s branch and changed lines?',
    detail:
      `${repository}\n\nStone will run git here to read the branch and the last commit, and never changes the repository. ` +
      'Git can run programs that a repository’s own settings name, so allow this only for a repository you trust.',
    confirmLabel: 'Allow Git'
  })
  if (!yes) return
  const allowed = useStone.getState().settings?.gitRepositories ?? []
  await useStone.getState().updateSettings({ gitRepositories: [...allowed, repository] })
  await refreshGit()
}

/** Takes the repository out of the app's settings: Stone runs no git there until it is shown again (decision 513). */
export async function stopGit(): Promise<void> {
  const repository = current.repository
  if (!repository || !current.allowed) return
  const allowed = useStone.getState().settings?.gitRepositories ?? []
  await useStone.getState().updateSettings({ gitRepositories: allowed.filter((each) => each !== repository) })
  await refreshGit()
}

export function followGit(): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null
  const soon = (): void => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => void refreshGit(), 400)
  }
  void refreshGit()
  const offVault = window.stone.vault.onEvent(soon)
  const offStore = useStone.subscribe((state, before) => {
    if (state.vaultPath !== before.vaultPath || state.settings?.gitRepositories !== before.settings?.gitRepositories) soon()
  })
  const poll = setInterval(() => {
    if (current.allowed && document.hasFocus()) void refreshGit()
  }, POLL_MS)
  window.addEventListener('focus', soon)
  return () => {
    if (timer) clearTimeout(timer)
    clearInterval(poll)
    offVault()
    offStore()
    window.removeEventListener('focus', soon)
  }
}
