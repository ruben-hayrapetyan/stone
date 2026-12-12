/**
 * A callout whose type holds a hyphen, as Obsidian's custom callouts do, is drawn as a callout with its marker hidden
 * (PROGRESS.md decision 324). It was a plain quote that showed `[!my-tip]`.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const NOTE = '# Tips\n\n> [!my-tip] Remember\n> Water the plants.\n\nThe end.\n'

beforeAll(() => {
  writeVault(vault, { 'Tips.md': NOTE })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', JSON.stringify('Tips.md'))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T

describe('a callout whose type holds a hyphen (decision 324)', () => {
  it('is drawn as a callout, its marker hidden', async () => {
    await until(() => evalIn<boolean>(`document.querySelector('.cm-content')?.innerText.includes('The end.') ?? false`), Boolean, 15_000)
    ok(dir, 'run', 'focus-note')
    ok(dir, 'select', String(NOTE.length))
    const line = await until(
      () => evalIn<{ callout: boolean; text: string } | null>(
        `(() => { const el = [...document.querySelectorAll('.cm-line')].find((l) => l.innerText.includes('Remember')); return el ? { callout: el.classList.contains('tok-line-callout'), text: el.innerText } : null })()`
      ),
      (found) => found !== null && found.callout,
      5000
    )
    // The line also holds the block handle, `⠿`, so its words are looked for rather than matched whole.
    expect(line!.text).toContain('Remember')
    expect(line!.text).not.toContain('[!')
  })
})
