/**
 * The terminal panel's arithmetic (PROGRESS.md decision 104): where a shell
 * starts, which shell, what its tab is called, how many characters fit, and
 * which tab comes to the front when one closes.
 */

/** The vault folder, or the folder of the note a terminal was asked for in. */
export function terminalCwd(vaultPath: string, notePath: string | null): string {
  const root = vaultPath.replace(/[\\/]+$/, '')
  const folder = notePath?.split('/').slice(0, -1).join('/') ?? ''
  return folder ? `${root}/${folder}` : root
}

/**
 * The folder asked for, or the nearest one above it still there: a note's folder can go while the note is
 * open, and the home folder, used before, was nowhere near the vault (decision 168).
 */
export function nearestFolder(dir: string, exists: (dir: string) => boolean): string | null {
  let at = dir.replace(/[\\/]+$/, '')
  while (at) {
    if (exists(at)) return at
    at = at.replace(/[\\/]?[^\\/]*$/, '')
  }
  return null
}

/**
 * The user's own shell, started as a login shell so their profile puts the
 * same programs on the path as in any other terminal. Only the environment
 * names it: nothing a vault's settings can set does (decision 89).
 */
export function shellFor(env: Record<string, string | undefined>, platform: string): { file: string; args: string[] } {
  if (platform === 'win32') return { file: env.COMSPEC?.trim() || 'cmd.exe', args: [] }
  const named = env.SHELL?.trim()
  return { file: named || (platform === 'darwin' ? '/bin/zsh' : '/bin/bash'), args: ['-l'] }
}

/** "zsh", then "zsh 2" and on, taking the lowest number free. */
export function tabName(shellPath: string, taken: string[]): string {
  const base = shellPath.replace(/^.*[\\/]/, '').replace(/\.exe$/i, '')
  if (!taken.includes(base)) return base
  let n = 2
  while (taken.includes(`${base} ${n}`)) n++
  return `${base} ${n}`
}

/** As many whole characters as fit, and never less than a sliver, so a hidden panel does not crush the shell. */
export function gridSize(width: number, height: number, cell: { width: number; height: number }): { cols: number; rows: number } {
  const cols = cell.width > 0 ? Math.floor(width / cell.width) : 0
  const rows = cell.height > 0 ? Math.floor(height / cell.height) : 0
  return { cols: Math.max(2, cols), rows: Math.max(1, rows) }
}

/** The tab in front after one closes: the same one, else the next, else the one before. */
export function nextActive(tabs: string[], closing: string, active: string | null): string | null {
  if (active !== closing) return active
  const at = tabs.indexOf(closing)
  return tabs[at + 1] ?? tabs[at - 1] ?? null
}

/**
 * The tab the keyboard moves to from tab `index` of `count` on `key`, as in any row of tabs: the arrows step
 * and go round, Home and End go to the ends. Null for a key that does not move it (decision 175).
 */
export function tabToFocus(index: number, count: number, key: string): number | null {
  if (key === 'ArrowRight') return (index + 1) % count
  if (key === 'ArrowLeft') return (index - 1 + count) % count
  if (key === 'Home') return 0
  if (key === 'End') return count - 1
  return null
}

/** The least the terminal panel and the editor above it are each given, in pixels. */
export const PANEL_MIN = 120
export const EDITOR_MIN = 140

/**
 * The panel's height in a column `room` pixels tall: what was asked for, but never so much that the editor goes
 * below its least height, as VS Code limits its panel (decision 163). In a column too short for both, the panel
 * keeps its own least height.
 */
export function panelHeight(wanted: number, room: number): number {
  return Math.max(PANEL_MIN, Math.min(Math.round(wanted), room - EDITOR_MIN))
}
