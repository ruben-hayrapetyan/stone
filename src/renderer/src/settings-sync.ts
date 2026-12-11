import { useStone } from './store'
import { readVaultKeys } from './components/VaultSet'

/**
 * A vault's own settings file can change while Stone runs: edited by hand, or
 * by a sync. Read the settings again when it does, and say what is wrong with
 * it rather than quietly using the app's.
 */
export function followVaultSettings(): () => void {
  void window.stone.settings.vaultProblem().then(sayProblem)
  readVaultKeys()
  // Every window hears of every vault's file; each reads its own settings
  // again, which costs one small read and avoids comparing two spellings of
  // one folder (a temporary folder is /var/… to one side and /private/var/… to the other).
  return window.stone.settings.onChanged(() => {
    void Promise.all([window.stone.settings.get(), window.stone.settings.vaultProblem()]).then(([settings, problem]) => {
      useStone.setState({ settings })
      sayProblem(problem)
    })
    readVaultKeys()
  })
}

let said: string | null = null

/**
 * An error stays until it is dismissed (decision 122), so the one about a file since fixed, or wrong in another
 * way now, stayed beside the new one; it is taken down here. The same problem is said once while it shows
 * (decision 172).
 */
function sayProblem(problem: string | null): void {
  const { toasts, toast, dismissToast } = useStone.getState()
  for (const old of toasts) if (old.tone === 'error' && old.message === said && said !== problem) dismissToast(old.id)
  if (problem && !toasts.some((shown) => shown.message === problem)) toast(problem, 'error')
  said = problem
}
