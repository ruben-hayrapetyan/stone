/**
 * What is said when a note changed on disk while it had unsaved edits
 * (decision 122). Stone saves the edits and keeps the other version beside
 * the note. The notice used to blame "another device", though a sync, another
 * program and a hand edit all look the same from here.
 */

/** A note's or a conflict copy's name, without its folder or `.md`. */
export function conflictCopyName(backupPath: string): string {
  return backupPath.slice(backupPath.lastIndexOf('/') + 1).replace(/\.md$/i, '')
}

/** "This note" did not say which, and the toast stays after its note is out of sight (decision 168). */
export function conflictMessage(relPath: string, backupPath: string): string {
  return `“${conflictCopyName(relPath)}” was changed outside Stone while you were editing it. Your version was saved, and the other one is kept as “${conflictCopyName(backupPath)}”.`
}
