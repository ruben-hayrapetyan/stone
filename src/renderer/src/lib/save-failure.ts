/**
 * What a failed save says, and when it is tried again.
 *
 * A save is written to a temporary file beside the note and then renamed over
 * it, so a refused write named that file (“.stone-35578-….tmp”), which the
 * user has never seen. The status went on reading "Saving", and nothing tried
 * again once the folder could be written, so the edits stayed unsaved until
 * the next keystroke.
 */
import { noteFileName } from './tree-label'

const TEMP_FILE = /“\.stone-[^”]*\.tmp”/g

export function saveFailureText(relPath: string, description: string): string {
  const fileName = relPath.slice(relPath.lastIndexOf('/') + 1)
  const reason = description.replace(TEMP_FILE, `“${fileName}”`)
  return `Couldn’t save “${noteFileName(relPath)}”. ${reason} Your edits are kept, and Stone will try again until it can.`
}

const FIRST_RETRY_MS = 2000
const LONGEST_WAIT_MS = 30_000

/** How long to wait before retry number `attempt`, counting from 0. */
export function retryDelay(attempt: number): number {
  return Math.min(FIRST_RETRY_MS * 2 ** Math.min(attempt, 10), LONGEST_WAIT_MS)
}
