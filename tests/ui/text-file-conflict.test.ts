/**
 * A change made on disk to an open code file while it was being typed in is kept, as a conflict copy beside it, and
 * Stone says so (PROGRESS.md decision 464). The typing's write went over it with nothing said.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, KEYS, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const file = path.join(vault, 'race.py')

beforeAll(() => {
  writeVault(vault, { 'Home.md': '# Home\n', 'race.py': 'a = 1\nb = 2\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('an open code file changed on disk while typing waits to be written (decision 464)', () => {
  it('keeps the change in a conflict copy, saves the typing, and says so', async () => {
    ok(dir, 'call', 'openDocument', JSON.stringify(file))
    await until(() => ok(dir, 'eval', "document.querySelector('.cm-content')?.textContent ?? ''").value, (text) =>
      String(text).includes('b = 2')
    )
    ok(dir, 'click', 'css=.cm-content')
    ok(dir, 'press', KEYS.docEnd)
    ok(dir, 'type', '# typed')
    fs.writeFileSync(file, 'a = 1\nb = 2\nc = 3  # from the formatter\n')
    const copies = await until(
      () => fs.readdirSync(vault).filter((name) => name.startsWith('race (conflict')),
      (names) => names.length === 1,
      8000
    )
    expect(fs.readFileSync(path.join(vault, copies[0]), 'utf8')).toContain('c = 3  # from the formatter')
    await until(() => fs.readFileSync(file, 'utf8'), (text) => text.includes('# typed'))
    const toasts = JSON.stringify(ok(dir, 'state', 'toasts'))
    expect(toasts).toContain('“race.py” was changed outside Stone while you were editing it.')
  })
})
