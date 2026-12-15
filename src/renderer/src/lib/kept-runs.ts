/** The note a block's run is filed under: its key less the block's id (`@3`) or place (`#0`). */
export function noteOfRunKey(key: string): string {
  return /^(.*?)(?:[@#]\d+)?$/.exec(key)![1]
}

/**
 * The runs to drop so that the outputs of at most `maxNotes` notes are kept (decision 641). A note's blocks go
 * together, as a notebook keeps every cell's output, the note run longest ago first; a note with a block running or
 * queued stays, and so does the note run last. Entries come least recently changed first.
 */
export function runsToDrop(entries: readonly { key: string; busy: boolean }[], maxNotes: number): string[] {
  const lastRun = new Map<string, number>()
  const busy = new Set<string>()
  entries.forEach((entry, at) => {
    const note = noteOfRunKey(entry.key)
    lastRun.set(note, at)
    if (entry.busy) busy.add(note)
  })
  const latest = entries.length > 0 ? noteOfRunKey(entries[entries.length - 1].key) : null
  const oldestFirst = [...lastRun].sort((a, b) => a[1] - b[1]).map(([note]) => note)
  let over = oldestFirst.length - maxNotes
  const dropped = new Set<string>()
  for (const note of oldestFirst) {
    if (over <= 0) break
    if (busy.has(note) || note === latest) continue
    dropped.add(note)
    over--
  }
  return entries.filter((entry) => dropped.has(noteOfRunKey(entry.key))).map((entry) => entry.key)
}
