import type { ThemeInfo } from './types'
import { BUILT_IN_THEMES, type ThemeSetting } from './themes'

/**
 * The theme picker's choices (PROGRESS.md decision 105). A look is the two
 * settings that decide what the app looks like: the built-in theme, and the
 * vault's stylesheet laid over it.
 */

export interface ThemeLook {
  theme: ThemeSetting
  activeTheme: string | null
}

export type ThemeChoice = { kind: 'built-in'; id: ThemeSetting; label: string } | { kind: 'vault'; relPath: string; label: string }

export function themeChoices(vaultThemes: ThemeInfo[]): ThemeChoice[] {
  const builtIn = BUILT_IN_THEMES.map((theme): ThemeChoice => ({ kind: 'built-in', id: theme.id, label: theme.label }))
  const vault = [...vaultThemes]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((theme): ThemeChoice => ({ kind: 'vault', relPath: theme.relPath, label: theme.name }))
  return [...builtIn, ...vault]
}

/** A built-in theme is shown alone, so what is picked is what is seen; a vault theme goes over the one chosen. */
export function lookOf(choice: ThemeChoice, saved: ThemeLook): ThemeLook {
  if (choice.kind === 'built-in') return { theme: choice.id, activeTheme: null }
  return { theme: saved.theme, activeTheme: choice.relPath }
}

export function chosenIndex(choices: ThemeChoice[], saved: ThemeLook): number {
  const vault = choices.findIndex((choice) => choice.kind === 'vault' && choice.relPath === saved.activeTheme)
  if (vault >= 0) return vault
  return choices.findIndex((choice) => choice.kind === 'built-in' && choice.id === saved.theme)
}

export function lookPatch(saved: ThemeLook, look: ThemeLook): Partial<ThemeLook> | null {
  const patch: Partial<ThemeLook> = {}
  if (look.theme !== saved.theme) patch.theme = look.theme
  if (look.activeTheme !== saved.activeTheme) patch.activeTheme = look.activeTheme
  return Object.keys(patch).length > 0 ? patch : null
}
