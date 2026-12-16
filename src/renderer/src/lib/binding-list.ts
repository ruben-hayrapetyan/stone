/**
 * A command's shortcuts as Settings lists and edits them, each key once. Adding ⌘P to Go to a file, which had it,
 * listed it twice, and the chips remove by key, so clicking either removed both (decision 679).
 */

/** The keys with `binding` added after them, or as they are when the command already has it. */
export function withBinding(keys: string[], binding: string): string[] {
  return keys.includes(binding) ? keys : [...keys, binding]
}

/** Each key once, where it first stands, as a settings file written by hand may hold one twice. */
export function listedOnce(keys: string[]): string[] {
  return [...new Set(keys)]
}
