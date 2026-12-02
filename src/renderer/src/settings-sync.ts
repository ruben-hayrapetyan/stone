import { useStone } from './store'

/**
 * A vault's own settings file can change while Stone runs: edited by hand, or
 * by a sync. Read the settings again when it does, and say what is wrong with
 * it rather than quietly using the app's.
 */
export function followVaultSettings(): () => void {
  void window.stone.settings.vaultProblem().then((problem) => {
    if (problem) useStone.getState().toast(problem, 'error')
  })
  // Every window hears of every vault's file; each reads its own settings
  // again, which costs one small read and avoids comparing two spellings of
  // one folder (a temporary folder is /var/… to one side and /private/var/… to the other).
  return window.stone.settings.onChanged(() => {
    void Promise.all([window.stone.settings.get(), window.stone.settings.vaultProblem()]).then(([settings, problem]) => {
      useStone.setState({ settings })
      if (problem) useStone.getState().toast(problem, 'error')
    })
  })
}
