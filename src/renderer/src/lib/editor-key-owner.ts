/**
 * Whether the note's editor gives up a key it answers itself, ⌘F for Find or ⌘B for Bold, to what the user chose in
 * Settings › Keyboard (decision 638): the key bound to another command or made the first of a pair, or the command
 * given other keys in its place. VS Code lets a user's binding win over an editor's default. Keys come normalised.
 */
export function editorGivesUp(
  key: string,
  commandId: string,
  userKeys: Readonly<Record<string, readonly string[]>>
): boolean {
  const own = userKeys[commandId]
  if (own !== undefined && !own.includes(key)) return true
  return Object.entries(userKeys).some(
    ([id, keys]) => id !== commandId && keys.some((binding) => binding.split(' ')[0] === key)
  )
}
