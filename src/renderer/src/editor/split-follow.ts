import type { ChangeSet, ChangeSpec, Text } from '@codemirror/state'
import { mirrorChange } from './store-sync'

/**
 * The change a split of a code or text file takes when another split of the file is typed in, so every split shows
 * one text, as a note's splits share one document (decision 613). Each split had its own document, and the one written
 * last replaced the other's typing. A split showing what the typed one showed takes the same change, its caret and
 * history mapped through it; one that drifted, as a read from disk can land in one split before the other, is brought
 * to the typed text by the part that differs. Null when it shows the typed text already.
 */
export function followedChange(shown: Text, before: Text, changes: ChangeSet, after: Text): ChangeSpec | null {
  if (shown.eq(before)) return changes
  return mirrorChange(shown.toString(), after.toString())
}
