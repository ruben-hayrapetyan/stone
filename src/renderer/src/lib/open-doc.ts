/**
 * When a copy of an open note's file arrives, whether it may replace what the
 * editor holds (decision 129). Opening a note, loading it into another split
 * and picking up a change made outside Stone each read the file and used to
 * decide this for themselves; opening a note again got it wrong and put the
 * disk copy back over typing not yet saved (decision 128).
 */

export interface OpenText {
  content: string
  /** The version of the file the text was read or last saved at. */
  hash: string | null
  /** Holds typing not yet saved. */
  dirty: boolean
}

export interface DiskCopy {
  content: string
  hash: string | null
}

/**
 * Whether the note keeps its own text: while it holds typing not yet saved,
 * and when it held some or its text changed while the file was being read,
 * since a save that finished meanwhile wrote newer text than the copy holds.
 * `before` is the note as the read began, `now` as it ended.
 */
export function keepsOwnText(before: OpenText | undefined, now: OpenText | undefined): boolean {
  if (now === undefined) return false
  return now.dirty || (before !== undefined && (before.dirty || before.content !== now.content))
}

/** What the note holds once the copy has arrived. */
export function afterRead(before: OpenText | undefined, now: OpenText | undefined, disk: DiskCopy): OpenText {
  if (now !== undefined && keepsOwnText(before, now)) return { content: now.content, hash: now.hash, dirty: now.dirty }
  return { content: disk.content, hash: disk.hash, dirty: false }
}
