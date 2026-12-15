import type { NoteMeta, Task } from '@shared/types'
import { byPlace, byRecent } from '@shared/vault-order'

type Listed<N, T> = { notes: N[]; tasks: T[] }

/**
 * The notes and tasks a window holds, with what changed since its last read put in (decision 659): each changed note
 * and its tasks in place of the old, each gone note's dropped. Unchanged, the lists are the same arrays.
 */
export function withChanges<N extends Pick<NoteMeta, 'relPath' | 'mtime'>, T extends Pick<Task, 'relPath' | 'line'>>(
  held: Listed<N, T>,
  changes: Listed<N, T> & { whole: boolean; gone: string[] }
): Listed<N, T> {
  if (changes.whole) return { notes: changes.notes, tasks: changes.tasks }
  const touched = new Set([...changes.gone, ...changes.notes.map((note) => note.relPath)])
  if (touched.size === 0) return held
  return {
    notes: [...held.notes.filter((note) => !touched.has(note.relPath)), ...changes.notes].sort(byRecent),
    tasks: [...held.tasks.filter((task) => !touched.has(task.relPath)), ...changes.tasks].sort(byPlace)
  }
}
