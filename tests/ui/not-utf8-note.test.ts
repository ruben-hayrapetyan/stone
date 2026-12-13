/**
 * A note not saved as UTF-8 is read-only until converted (PROGRESS.md decision 481). Older Windows tools saved text
 * as Windows-1252, in which "Café" ends in a byte that is no UTF-8. Stone showed it as "Caf�", and the first save,
 * from one letter typed anywhere in it, wrote the � into the file for good.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const file = path.join(vault, 'Old.md')
/** "Café" as Windows-1252. */
const OLD = Buffer.from([...Buffer.from('# Old\n\nCaf'), 0xe9, ...Buffer.from('\n')])

beforeAll(() => {
  writeVault(vault, { 'Plain.md': '# Plain\n' })
  fs.writeFileSync(file, OLD)
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const bytes = (): Buffer => fs.readFileSync(file)
const settle = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

describe('a note saved as Windows-1252 (decision 481)', () => {
  it('opens read-only with a notice, and typing leaves the file as it was', async () => {
    ok(dir, 'call', 'openNote', '"Old.md"')
    await until(() => evalIn<string>("document.querySelector('.note .cm-content')?.innerText ?? ''"), (text) =>
      text.includes('Caf')
    )
    ok(dir, 'click', 'css=.note .cm-content')
    ok(dir, 'press', 'Mod+End')
    ok(dir, 'type', ' typed')
    await settle(1500)
    expect(bytes().toString('latin1')).toBe(OLD.toString('latin1'))
    expect(evalIn<boolean>("document.querySelector('.note__notice') !== null")).toBe(true)
  })

  it('is converted to UTF-8 on request, keeping its letters, and then takes typing', async () => {
    ok(dir, 'click', 'text=Convert to UTF-8')
    await until(() => bytes().toString('utf8'), (text) => text === '# Old\n\nCafé\n', 5000)
    await until(() => evalIn<boolean>("document.querySelector('.note__notice') === null"), Boolean)
    ok(dir, 'click', 'css=.note .cm-content')
    ok(dir, 'press', 'Mod+End')
    ok(dir, 'type', ' au lait')
    expect(await until(() => bytes().toString('utf8'), (text) => text.includes('au lait'), 5000)).toBe(
      '# Old\n\nCafé\n au lait'
    )
  })
})
