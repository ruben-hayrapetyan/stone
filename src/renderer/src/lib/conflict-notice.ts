/**
 * What is said when a note changed on disk while it had unsaved edits
 * (decision 122). Stone saves the edits and keeps the other version beside
 * the note. The notice used to blame "another device", though a sync, another
 * program and a hand edit all look the same from here.
 */

/** The conflict copy's name, without its folder or `.md`. */
export function conflictCopyName(backupPath: string): string {
  return backupPath.slice(backupPath.lastIndexOf('/') + 1).replace(/\.md$/i, '')
}

export function conflictMessage(backupPath: string): string {
  return `This note was changed outside Stone while you were editing it. Your version was saved, and the other one is kept as “${conflictCopyName(backupPath)}”.`
}
