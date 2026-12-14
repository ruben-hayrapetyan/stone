/**
 * A day with a time is edited in a field for both (third audit, canvas-views 15). `due: 2026-12-20T14:00` showed as
 * "2026-12-20 14:00" in the table, but its cell and the Properties panel opened a day field, empty, and a day picked
 * there was written without the time.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Plans/Delta.md': '---\ndue: 2026-12-20T14:00\n---\n\nDelta.\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const delta = (): string => fs.readFileSync(path.join(vault, 'Plans/Delta.md'), 'utf8')
const focusedField = (): string => evalIn("document.activeElement.type + ' ' + document.activeElement.value")

/** Sets the focused field's value as a picker does, through the setter React listens behind. */
const pick = (value: string): void => {
  ok(dir, 'eval', `(() => {
    const input = document.activeElement
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(value)})
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })()`)
}

const view = JSON.stringify({
  ...{ id: 'due', name: 'Due', icon: '', kind: 'table', source: 'notes', folder: 'Plans' },
  ...{ filters: [], sorts: [], groupBy: null, columns: ['title', 'due'] }
})

describe('a day with a time (third audit, canvas-views 15)', () => {
  it("opens in its table cell's field, time and all, and a day picked keeps the time", async () => {
    ok(dir, 'call', 'saveView', view)
    ok(dir, 'run', 'view-views')
    await until(() => evalIn<number>("document.querySelectorAll('.dbtable tbody tr').length"), (rows) => rows === 1)
    ok(dir, 'click', 'css=.dbtable tbody tr:nth-child(1) td:nth-child(2)')
    expect(focusedField()).toBe('datetime-local 2026-12-20T14:00')
    pick('2026-12-21T14:00')
    ok(dir, 'press', 'Enter')
    await until(delta, (text) => text.includes('due: 2026-12-21T14:00\n'), 5000)
  })

  it('shows in the Properties panel, time and all', async () => {
    ok(dir, 'call', 'openNote', '"Plans/Delta.md"')
    await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === 'Plans/Delta.md')
    ok(dir, 'run', 'properties')
    await until(() => evalIn<boolean>("document.getElementById('prop-due') !== null"), Boolean)
    expect(evalIn<string>("document.getElementById('prop-due').type + ' ' + document.getElementById('prop-due').value"))
      .toBe('datetime-local 2026-12-21T14:00')
  })
})
