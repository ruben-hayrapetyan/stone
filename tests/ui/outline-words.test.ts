/**
 * The Outline and "go to heading" name a heading as the note shows it (PROGRESS.md decision 258). They listed the
 * heading's markdown, so "## **Bold** part" showed its stars and a link its brackets, beside a note that showed
 * "Bold part" and "the plan".
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Launch.md': '# Launch\n\n## **Bold** part\n\nOne.\n\n## See [[Plan|the plan]]\n\nTwo.\n',
    'Plan.md': '# Plan\n'
  })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', JSON.stringify('Launch.md'))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const outline = (): string[] => evalIn("[...document.querySelectorAll('.outline__row')].map((r) => r.innerText)")
const rows = (): string[] =>
  evalIn("[...document.querySelectorAll('.palette__row .palette__label')].map((r) => [...r.childNodes].filter((n) => !n.classList?.contains('palette__sub')).map((n) => n.textContent).join(''))")

describe('a heading with marks and a link (decision 258)', () => {
  it('is listed in the Outline by the words the note shows', async () => {
    ok(dir, 'run', 'outline')
    expect(await until(outline, (found) => found.length === 3)).toEqual(['Launch', 'Bold part', 'See the plan'])
  })

  it('is found and shown by those words in go to heading', async () => {
    ok(dir, 'press', 'Mod+p')
    await until(() => evalIn<boolean>("Boolean(document.querySelector('[aria-label=\"Go to file\"] input'))"), (open) => open)
    ok(dir, 'type', '@bold part')
    expect(await until(rows, (found) => found.length > 0 && !found[0].includes('Launch'))).toEqual(['Bold part'])
    ok(dir, 'press', 'Escape')
  })
})
