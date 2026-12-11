import type { CommandDef } from './commands'
import { useStone } from './store'
import { editorFor } from './editor/insert'
import { startComparing } from './editor/compare'
import { allowGit, gitSnapshot, refreshGit } from './git-state'
import { IconHistory, IconRefresh } from './ui/icons'

async function compareWithLastCommit(): Promise<void> {
  const { activeRelPath: relPath, toast } = useStone.getState()
  const view = relPath ? editorFor(relPath) : null
  if (!relPath || !view) return
  const git = gitSnapshot()
  if (!git.repository) return toast(NOT_A_REPOSITORY, 'info')
  // Once allowed, the comparison asked for goes ahead rather than waiting to be asked again (decision 166).
  if (!git.allowed) {
    await allowGit()
    if (!gitSnapshot().allowed) return
  }
  const head = await window.stone.git.headText(relPath)
  if (head === null) return toast('This note is not in the last commit.', 'info')
  startComparing(view, head, 'the last commit')
}

const NOT_A_REPOSITORY = 'This vault is not in a Git repository.'

// Refresh and Show Git said nothing where they had nothing to do, which read as broken (decision 168).
async function refreshGitCommand(): Promise<void> {
  await refreshGit()
  if (!gitSnapshot().repository) useStone.getState().toast(NOT_A_REPOSITORY, 'info')
}

function allowGitCommand(): void {
  const git = gitSnapshot()
  if (!git.repository) return useStone.getState().toast(NOT_A_REPOSITORY, 'info')
  if (git.allowed) return useStone.getState().toast('Git is already shown for this vault.', 'info')
  void allowGit()
}

/** Reading Git, as decision 98 allows: no command here changes the repository. */
export const GIT_COMMANDS: CommandDef[] = [
  {
    id: 'compare-with-last-commit',
    label: 'Compare with the last commit',
    group: 'Editor',
    icon: IconHistory,
    defaultKeys: [],
    run: () => void compareWithLastCommit()
  },
  {
    id: 'refresh-git',
    label: 'Refresh Git',
    group: 'App',
    icon: IconRefresh,
    defaultKeys: [],
    run: () => void refreshGitCommand()
  },
  {
    id: 'allow-git',
    label: 'Show Git for this vault',
    group: 'App',
    icon: IconHistory,
    defaultKeys: [],
    run: allowGitCommand
  }
]
