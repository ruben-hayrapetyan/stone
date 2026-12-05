/**
 * The high-contrast themes (PROGRESS.md decision 106) are held to WCAG's
 * enhanced bar by reading the stylesheet itself: text at 7:1 against every
 * ground it sits on, and borders and the focus ring at 3:1.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { contrastRatio, over, parseColor } from '@shared/contrast'

const css = fs.readFileSync(path.join(__dirname, '../../src/renderer/src/styles/tokens.css'), 'utf8')

/** The custom properties a theme block sets, with `var()` references followed within the block. */
function themeTokens(selector: string): Map<string, string> {
  const start = css.indexOf(`${selector} {`)
  expect(start, `${selector} is in tokens.css`).toBeGreaterThan(-1)
  const body = css.slice(start, css.indexOf('\n}', start))
  const tokens = new Map<string, string>()
  for (const [, name, value] of body.matchAll(/(--[\w-]+):\s*([^;]+);/g)) tokens.set(name, value.trim())
  const resolve = (value: string, depth = 0): string => {
    const ref = /^var\((--[\w-]+)\)$/.exec(value)
    return ref && depth < 5 && tokens.has(ref[1]) ? resolve(tokens.get(ref[1])!, depth + 1) : value
  }
  for (const [name, value] of tokens) tokens.set(name, resolve(value))
  return tokens
}

/** Every colour token the light theme sets, which a theme has to set too or inherit the light one by accident. */
const colourTokens = [...themeTokens(':root,\n:root[data-theme=\'light\']')].filter(([, value]) => parseColor(value) !== null || value.startsWith('var(')).map(([name]) => name)

const GROUNDS = ['--bg-page', '--bg-app', '--bg-sidebar', '--bg-panel', '--bg-surface', '--bg-raised', '--bg-input']
const TEXT = ['--text', '--text-strong', '--text-muted', '--text-faint', '--text-ghost', '--link', '--red', '--green', '--yellow', '--purple']
const CODE = ['--code-keyword', '--code-string', '--code-number', '--code-comment', '--code-function', '--code-type', '--code-variable', '--code-property', '--code-operator', '--code-invalid']
const LINES = ['--border-faint', '--border-hair', '--border', '--border-strong', '--focus-ring']

for (const theme of ['contrast-dark', 'contrast-light']) {
  describe(`the ${theme} theme`, () => {
    const tokens = themeTokens(`:root[data-theme='${theme}']`)
    const value = (name: string): string => tokens.get(name) ?? ''
    const ratio = (fg: string, bg: string): number => contrastRatio(value(fg), value(bg))
    /** A wash such as hover or selection, as it lands on the page. */
    const washed = (wash: string): string => {
      const top = parseColor(value(wash))!
      const page = parseColor(value('--bg-page'))!
      const { r, g, b } = over(top, page)
      return `rgb(${r} ${g} ${b})`
    }

    it('sets every colour itself rather than falling back to the light theme’s', () => {
      expect(colourTokens.filter((name) => !tokens.has(name))).toEqual([])
    })

    it('puts text at 7:1 or more on every ground', () => {
      const short = GROUNDS.flatMap((bg) => [...TEXT, ...CODE].map((fg) => [fg, bg, ratio(fg, bg)] as const)).filter(([, , r]) => r < 7)
      expect(short).toEqual([])
    })

    it('keeps text at 7:1 under a hover, a selection and a tooltip, and on the accent', () => {
      for (const wash of ['--bg-hover', '--bg-active', '--bg-selected', '--bg-selected-strong']) {
        expect(contrastRatio(value('--text'), washed(wash)), wash).toBeGreaterThanOrEqual(7)
      }
      expect(ratio('--text-tooltip', '--bg-tooltip')).toBeGreaterThanOrEqual(7)
      expect(ratio('--accent-ink', '--accent')).toBeGreaterThanOrEqual(7)
    })

    it('draws borders, the focus ring and panel edges at 3:1 or more', () => {
      const short = ['--bg-page', '--bg-sidebar'].flatMap((bg) => LINES.map((line) => [line, bg, ratio(line, bg)] as const)).filter(([, , r]) => r < 3)
      expect(short).toEqual([])
      expect(ratio('--pane-border', '--bg-window')).toBeGreaterThanOrEqual(3)
    })
  })
}
