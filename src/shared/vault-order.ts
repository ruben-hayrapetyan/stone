import type { NoteMeta, Task } from './types'

/**
 * The orders notes and tasks are listed in, by main for a whole read and by a window for what changed since, so the
 * two agree (decision 659). A tie between notes went by when main first read them, which a window cannot know.
 */

const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

/** Newest first, as the note list shows them; notes as new as each other by path. */
export const byRecent = (a: Pick<NoteMeta, 'relPath' | 'mtime'>, b: Pick<NoteMeta, 'relPath' | 'mtime'>): number =>
  b.mtime - a.mtime || byText(a.relPath, b.relPath)

/** By note path, then by line. */
export const byPlace = (a: Pick<Task, 'relPath' | 'line'>, b: Pick<Task, 'relPath' | 'line'>): number =>
  byText(a.relPath, b.relPath) || a.line - b.line
