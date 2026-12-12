/**
 * An unlinked mention of a note named in any alphabet is the name standing as a word (PROGRESS.md decision 276).
 * A word's edge was read as `\w`, which knows only A to Z, so "Еревану" was a mention of the note "Ереван", and
 * Link wrote `[[Ереван]]у`.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Ереван.md': '# Ереван\n',
    'Trip.md': 'Еревану привет.\nЕреван ждёт.\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const onDisk = (): string => fs.readFileSync(path.join(vault, 'Trip.md'), 'utf8')
const mentionRows = (): string[] =>
  ok(dir, 'eval', `[...document.querySelectorAll('.panelrow--split .panelrow__sub')].map((sub) => sub.textContent)`).value as string[]

describe('a mention of a note named in Cyrillic (decision 276)', () => {
  it('is listed where the name stands whole, and linked there', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Ереван.md'))
    await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === 'Ереван.md')
    ok(dir, 'run', 'show-links')
    expect(await until(mentionRows, (rows) => rows.length > 0, 10_000)).toEqual(['Ереван ждёт.'])
    const [x, y] = ok(dir, 'eval', `(() => {
      const box = document.querySelector('.panelrow--split .btn').getBoundingClientRect()
      return [box.x + box.width / 2, box.y + box.height / 2]
    })()`).value as [number, number]
    ok(dir, 'click', `${Math.round(x)},${Math.round(y)}`)
    expect(await until(onDisk, (text) => text.includes('[['), 10_000)).toBe('Еревану привет.\n[[Ереван]] ждёт.\n')
  })
})
