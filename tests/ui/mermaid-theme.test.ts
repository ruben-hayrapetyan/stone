/**
 * A Mermaid diagram follows the theme, as program figures and `svg` blocks do (PROGRESS.md decision 683, the fourth
 * audit's figures-outputs 14). Mermaid was set up once with the theme of the first diagram's moment, so after a switch
 * from dark to light its boxes stayed black on the white page, in every note, until Stone restarted.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const DIAGRAM = '# Flow\n\n```mermaid\ngraph TD\n  A[Start] --> B[End]\n```\n'

/** How light a diagram's first box is, 0 to 255, or -1 before it is drawn. */
const boxLightness = (): number =>
  ok(dir, 'eval', `(() => {
    const rect = document.querySelector('.cm-embed--mermaid svg .node rect, .cm-embed--mermaid svg .node polygon')
    if (!rect) return -1
    const [r, g, b] = getComputedStyle(rect).fill.match(/\\d+/g).map(Number)
    return Math.round((r + g + b) / 3)
  })()`).value as number

beforeAll(() => {
  writeVault(vault, { 'Flow.md': DIAGRAM })
  ok(dir, 'launch', '--vault', vault, '--settings', '{"theme":"dark"}')
  ok(dir, 'call', 'openNote', '"Flow.md"')
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('a Mermaid diagram and the theme (decision 683)', () => {
  it('is drawn dark in a dark theme', async () => {
    expect(await until(boxLightness, (value) => value >= 0, 20_000)).toBeLessThan(110)
  })

  it('is drawn again light once the theme is light, and dark again after', async () => {
    ok(dir, 'call', 'updateSettings', '{"theme":"light"}')
    expect(await until(boxLightness, (value) => value > 150, 10_000).catch(boxLightness)).toBeGreaterThan(150)
    ok(dir, 'call', 'updateSettings', '{"theme":"dark"}')
    const dark = await until(boxLightness, (value) => value >= 0 && value < 110, 10_000).catch(boxLightness)
    expect(dark).toBeLessThan(110)
  })
})
