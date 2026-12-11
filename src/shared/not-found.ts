/**
 * Why a run's shell exited 127 (decision 168). The shell's own "command not found" names neither the setting
 * that holds the command nor the PATH a login shell gives, so a missing interpreter read as Stone's fault.
 */
export function notFoundHint(code: number | null, command: string, label: string): string | null {
  if (code !== 127) return null
  return `The shell found no “${programOf(command)}” (exit 127): is it installed, and on the PATH? ${label}’s command is in Settings, under Code.`
}

/** The command's first word, or the whole of a quoted first word, as the shell reads it. */
function programOf(command: string): string {
  const text = command.trim()
  const quote = text[0]
  if (quote !== '"' && quote !== "'") return text.split(/\s+/)[0]
  const end = text.indexOf(quote, 1)
  return end === -1 ? text.slice(1) : text.slice(1, end)
}
