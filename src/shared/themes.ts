import type { Settings } from './types'

/**
 * The built-in themes (PROGRESS.md decisions 105 and 106), and the questions
 * every part of the app asks of them: which one is painted, and is it dark.
 */

export type ThemeSetting = Settings['theme']
export type PaintedTheme = Exclude<ThemeSetting, 'system'>

const LABELS: Record<ThemeSetting, string> = {
  system: 'System',
  light: 'Limestone',
  dark: 'Basalt',
  tango: 'Tango',
  'contrast-dark': 'High contrast dark',
  'contrast-light': 'High contrast light'
}

export const BUILT_IN_THEMES: readonly { id: ThemeSetting; label: string }[] = (Object.keys(LABELS) as ThemeSetting[]).map((id) => ({
  id,
  label: LABELS[id]
}))

/** The title bar button's round; the high-contrast themes are chosen on purpose, not stepped through. */
const CYCLE: readonly ThemeSetting[] = ['system', 'light', 'dark', 'tango']

export function paintedTheme(theme: ThemeSetting, systemDark: boolean): PaintedTheme {
  if (theme === 'system') return systemDark ? 'dark' : 'light'
  return theme
}

/** The preload paints dark until it hears otherwise, so a page with no theme yet is dark. */
export function isDarkTheme(painted: string | undefined): boolean {
  return painted !== 'light' && painted !== 'contrast-light'
}

export function nextTheme(theme: ThemeSetting): ThemeSetting {
  const at = CYCLE.indexOf(theme)
  return CYCLE[(at + 1) % CYCLE.length]
}

export function themeLabel(theme: ThemeSetting): string {
  return LABELS[theme]
}
