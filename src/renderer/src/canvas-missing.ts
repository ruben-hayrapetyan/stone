import { useEffect, useState } from 'react'
import { onFileChanged } from './file-changes'

const NONE: ReadonlySet<string> = new Set()

/**
 * The files a board's cards name that are not in the vault, asked of main again as any of them comes or goes, for
 * their cards to say so: a card for a deleted PDF or board looked like one for a file there (decision 585).
 */
export function useMissingFiles(files: string[]): ReadonlySet<string> {
  const [missing, setMissing] = useState(NONE)
  const [changes, setChanges] = useState(0)
  const key = files.join('\n')

  useEffect(
    () =>
      onFileChanged((changed) => {
        if (files.includes(changed)) setChanges((count) => count + 1)
      }),
    // Kept by the paths, as `files` is a new list on each draw.
    [key]
  )

  useEffect(() => {
    if (files.length === 0) {
      setMissing(NONE)
      return
    }
    let live = true
    void window.stone.canvas
      .missing(files)
      .then((gone) => {
        if (live) setMissing(new Set(gone))
      })
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [key, changes])

  return missing
}
