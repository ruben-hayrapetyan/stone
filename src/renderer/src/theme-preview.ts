import { lookPatch, type ThemeLook } from '@shared/theme-picker'
import { applyThemeAttribute, useStone } from './store'

/**
 * Showing a theme before it is chosen (PROGRESS.md decision 105). The page is
 * repainted without touching the settings, and the look saved when the preview
 * began is put back unless another is kept.
 */

let saved: ThemeLook | null = null
/** Stylesheets arrive out of order when the selection moves quickly; only the latest is shown. */
let request = 0

export function savedLook(): ThemeLook {
  const settings = useStone.getState().settings
  return { theme: settings?.theme ?? 'system', activeTheme: settings?.activeTheme ?? null }
}

async function paint(look: ThemeLook): Promise<void> {
  applyThemeAttribute(look.theme)
  const mine = ++request
  const css = await window.stone.vault.themeCss(look.activeTheme).catch(() => '')
  const style = document.getElementById('stone-theme')
  if (mine === request && style) style.textContent = css
}

export function previewLook(look: ThemeLook): void {
  saved ??= savedLook()
  void paint(look)
}

/**
 * Ends a preview, keeping `look` if one is given and putting the saved look
 * back otherwise. Keeping works with no preview running too, for a theme chosen
 * from the keyboard without one.
 */
export function endPreview(look: ThemeLook | null): void {
  if (!saved && !look) return
  const before = saved ?? savedLook()
  saved = null
  const patch = look ? lookPatch(before, look) : null
  if (patch) {
    request++
    void useStone.getState().updateSettings(patch)
  }
  void paint(look ?? before)
}
