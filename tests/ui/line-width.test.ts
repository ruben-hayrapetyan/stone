/**
 * Settings › Line width sets how wide the page's text runs (PROGRESS.md decision 631, the fourth audit's
 * settings-keys 5). The slider wrote `editorWidth` and said "708px of measure.", but no stylesheet read it: the page
 * was as wide at 560 as at 1000, and only the text size moved it. The width is now the measure at 16 px text, and it
 * still grows with the text size, so a larger text keeps as many words to a line.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  const words = Array.from({ length: 400 }, (_, i) => `word${i}`).join(' ')
  writeVault(vault, { 'Wide.md': `# Wide\n\n${words}\n` })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const width = (): number =>
  ok(dir, 'eval', `Math.round(document.querySelector('.note__wrap')?.getBoundingClientRect().width ?? 0)`).value
async function widthAt(settings: Record<string, number>): Promise<number> {
  const before = width()
  ok(dir, 'call', 'updateSettings', JSON.stringify(settings))
  await until(width, (now) => now !== before, 3000).catch(width)
  await new Promise((done) => setTimeout(done, 200))
  return width()
}

describe('the Line width setting (decision 631)', () => {
  beforeAll(async () => {
    ok(dir, 'resize', '1800x1000')
    ok(dir, 'call', 'openNote', JSON.stringify('Wide.md'), '{"keep":true}')
    await until(width, (now) => now > 0)
    if (ok(dir, 'state').sidebarOpen) ok(dir, 'call', 'toggleSidebar')
  })

  it('makes the page as wide as it says at 16 px text', async () => {
    const narrow = await widthAt({ editorFontSize: 16, editorWidth: 560 })
    const wide = await widthAt({ editorWidth: 1000 })
    expect(wide - narrow).toBe(440)
  })

  it('still grows with the text size', async () => {
    const at16 = await widthAt({ editorFontSize: 16, editorWidth: 800 })
    const at20 = await widthAt({ editorFontSize: 20 })
    expect(at20 - at16).toBe(200)
  })
})
