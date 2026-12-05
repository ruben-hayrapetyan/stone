import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { chosenIndex, lookOf, lookPatch, themeChoices, type ThemeLook } from '@shared/theme-picker'

const vaultThemes = [
  { relPath: 'Themes/zinc.css', name: 'Zinc', author: null, description: null },
  { relPath: 'Themes/amber.css', name: 'Amber', author: 'A', description: 'Warm' }
]
const saved: ThemeLook = { theme: 'dark', activeTheme: null }

describe('themeChoices', () => {
  it('lists the built-in themes first, then the vault’s by name', () => {
    const labels = themeChoices(vaultThemes).map((choice) => choice.label)
    expect(labels).toEqual(['System', 'Limestone', 'Basalt', 'Tango', 'High contrast dark', 'High contrast light', 'Amber', 'Zinc'])
  })
})

describe('lookOf', () => {
  it('shows a built-in theme on its own, without the vault’s theme over it', () => {
    expect(lookOf({ kind: 'built-in', id: 'tango', label: 'Tango' }, { theme: 'dark', activeTheme: 'Themes/zinc.css' })).toEqual({
      theme: 'tango',
      activeTheme: null
    })
  })

  it('lays a vault theme over the built-in one already chosen', () => {
    expect(lookOf({ kind: 'vault', relPath: 'Themes/zinc.css', label: 'Zinc' }, saved)).toEqual({ theme: 'dark', activeTheme: 'Themes/zinc.css' })
  })
})

describe('chosenIndex', () => {
  const choices = themeChoices(vaultThemes)

  it('starts on the vault theme in force, or else on the built-in one', () => {
    expect(chosenIndex(choices, { theme: 'dark', activeTheme: 'Themes/zinc.css' })).toBe(7)
    expect(chosenIndex(choices, saved)).toBe(2)
  })

  it('starts on the built-in theme when the vault theme in force has gone', () => {
    expect(chosenIndex(choices, { theme: 'light', activeTheme: 'Themes/gone.css' })).toBe(1)
  })
})

describe('lookPatch', () => {
  it('saves only what changed, and nothing when nothing did', () => {
    expect(lookPatch(saved, { theme: 'tango', activeTheme: null })).toEqual({ theme: 'tango' })
    expect(lookPatch(saved, { theme: 'dark', activeTheme: 'Themes/zinc.css' })).toEqual({ activeTheme: 'Themes/zinc.css' })
    expect(lookPatch(saved, saved)).toBeNull()
  })
})

describe('the theme picker, for any vault themes and choice', () => {
  it('starts on a choice that shows what is saved, when that is still there to choose', () => {
    const name = fc.stringMatching(/^[a-z]{1,8}$/)
    fc.assert(
      fc.property(fc.uniqueArray(name, { maxLength: 6 }), fc.nat(20), (names, pick) => {
        const themes = names.map((n) => ({ relPath: `Themes/${n}.css`, name: n, author: null, description: null }))
        const choices = themeChoices(themes)
        const look = lookOf(choices[pick % choices.length], saved)
        const start = choices[chosenIndex(choices, look)]
        expect(lookOf(start, look)).toEqual(look)
        expect(lookPatch(look, lookOf(start, look))).toBeNull()
      })
    )
  })
})
