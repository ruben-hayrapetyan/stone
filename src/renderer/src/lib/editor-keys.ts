/**
 * Keys the note's editor gives up off the Mac, where they are an app
 * command's (decision 120). On a Mac the terminal is Ctrl+` and inline code
 * is Cmd+`, and going back has Ctrl+-; elsewhere Ctrl is the only such key
 * and VS Code's Alt+Left goes back, so the editor's own bindings for those
 * keys took them first and the commands never ran from inside a note.
 */
const APP_KEYS_OFF_MAC = ['Mod-`', 'Alt-ArrowLeft', 'Alt-ArrowRight']

export function leftToApp<T extends { key?: string }>(bindings: readonly T[], isMac: boolean): T[] {
  if (isMac) return [...bindings]
  return bindings.filter((binding) => binding.key === undefined || !APP_KEYS_OFF_MAC.includes(binding.key))
}
