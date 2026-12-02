import { useStone } from './store'
import { describeError } from './lib/errors'
import { retryDelay, saveFailureText } from './lib/save-failure'

/**
 * A note whose save failed is shown as not saved, said so once, and saved
 * again on a lengthening wait until a save goes through; see `lib/save-failure`.
 */
const attempts = new Map<string, number>()
const timers = new Map<string, ReturnType<typeof setTimeout>>()

function setSaveError(relPath: string, saveError: string | null): void {
  useStone.setState((state) =>
    state.docs[relPath] ? { docs: { ...state.docs, [relPath]: { ...state.docs[relPath], saveError } } } : state
  )
}

function stopRetrying(relPath: string): void {
  clearTimeout(timers.get(relPath))
  timers.delete(relPath)
}

export function saveFailed(relPath: string, error: unknown): void {
  const text = saveFailureText(relPath, describeError(error))
  // One toast per failure, not one per retry: the header keeps saying it meanwhile.
  if (!useStone.getState().docs[relPath]?.saveError) useStone.getState().toast(text, 'error')
  setSaveError(relPath, text)

  const attempt = attempts.get(relPath) ?? 0
  attempts.set(relPath, attempt + 1)
  stopRetrying(relPath)
  timers.set(
    relPath,
    setTimeout(() => {
      timers.delete(relPath)
      void useStone.getState().saveDoc(relPath)
    }, retryDelay(attempt))
  )
}

export function saveSucceeded(relPath: string): void {
  stopRetrying(relPath)
  attempts.delete(relPath)
  if (useStone.getState().docs[relPath]?.saveError) setSaveError(relPath, null)
}

/** The header's Retry: at once, and back to a short wait should it fail again. */
export function retrySave(relPath: string): Promise<void> {
  stopRetrying(relPath)
  attempts.delete(relPath)
  return useStone.getState().saveDoc(relPath)
}
