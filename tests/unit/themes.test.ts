import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { BUILT_IN_THEMES, isDarkTheme, nextTheme, paintedTheme, themeLabel } from '@shared/themes'

describe('paintedTheme', () => {
  it('follows the system when asked to, and is otherwise the theme chosen', () => {
    expect(paintedTheme('system', true)).toBe('dark')
    expect(paintedTheme('system', false)).toBe('light')
    expect(paintedTheme('tango', false)).toBe('tango')
    expect(paintedTheme('contrast-light', true)).toBe('contrast-light')
  })
})

describe('isDarkTheme', () => {
  it('counts both light themes as light and every other as dark', () => {
    expect(isDarkTheme('light')).toBe(false)
    expect(isDarkTheme('contrast-light')).toBe(false)
    expect(isDarkTheme('dark')).toBe(true)
    expect(isDarkTheme('tango')).toBe(true)
    expect(isDarkTheme('contrast-dark')).toBe(true)
  })

  it('takes a page with no theme stamped yet as dark, which is what the preload starts with', () => {
    expect(isDarkTheme(undefined)).toBe(true)
  })
})

describe('nextTheme', () => {
  it('steps the title bar button through system, Limestone, Basalt and Tango', () => {
    expect(nextTheme('system')).toBe('light')
    expect(nextTheme('light')).toBe('dark')
    expect(nextTheme('dark')).toBe('tango')
    expect(nextTheme('tango')).toBe('system')
  })

  it('goes back to the system from a high-contrast theme, which is a deliberate choice rather than a step', () => {
    expect(nextTheme('contrast-dark')).toBe('system')
    expect(nextTheme('contrast-light')).toBe('system')
  })
})

describe('themeLabel', () => {
  it('gives each built-in theme its name', () => {
    expect(themeLabel('light')).toBe('Limestone')
    expect(themeLabel('contrast-dark')).toBe('High contrast dark')
  })
})

describe('built-in themes, for any of them', () => {
  it('names each once and paints a theme that is one of them', () => {
    const ids = BUILT_IN_THEMES.map((theme) => theme.id)
    expect(new Set(ids).size).toBe(ids.length)
    fc.assert(
      fc.property(fc.constantFrom(...ids), fc.boolean(), (id, systemDark) => {
        expect(ids).toContain(paintedTheme(id, systemDark))
        expect(ids).toContain(nextTheme(id))
        expect(themeLabel(id)).not.toBe('')
      })
    )
  })
})
