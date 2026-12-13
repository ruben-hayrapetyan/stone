/**
 * A view's timeline places notes by the date property it is set to (PROGRESS.md decision 509). It placed a note by
 * its `date:`, or a date in its name, and put every other note under "No date", so a view of projects with `due:`
 * days showed them all there. The setting is saved with the view, and the builder offers the vault's date properties.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Jobs/Roof.md': '---\ndue: 2026-12-09\nstatus: open\n---\n# Roof\n',
    'Jobs/Garden.md': '---\ndue: 2026-12-20\ndate: 2026-11-02\n---\n# Garden\n',
    'Jobs/Shed.md': '---\nstatus: open\n---\n# Shed\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const view = (timelineBy?: string): string =>
  JSON.stringify({
    id: 'jobs',
    name: 'Jobs',
    icon: '',
    kind: 'timeline',
    source: 'notes',
    folder: 'Jobs',
    filters: [],
    sorts: [{ property: 'title', direction: 'asc' }],
    groupBy: null,
    columns: ['title'],
    ...(timelineBy ? { timelineBy } : {})
  })

/** Each day on the timeline with the notes under it, "No date" last as `none`. */
const DAYS = `[...document.querySelectorAll('.timeline__day')].map((day) => {
  const [label, when] = [...day.querySelectorAll('.timeline__date > *')].map((part) => part.textContent)
  const names = [...day.querySelectorAll('.timeline__item b')].map((name) => name.textContent.trim())
  return [label === 'No date' ? 'none' : when, ...names].join(' ')
})`
const days = (): string[] => ok(dir, 'eval', DAYS).value as string[]

const DATES_FROM = `[...document.querySelectorAll('.builder__row')]
  .find((row) => row.textContent.startsWith('Dates from'))?.querySelector('select')`
const CONFIGURE = `[...document.querySelectorAll('.dbview button')].find((b) => b.textContent.trim() === 'Configure')`

describe('a view’s timeline (decision 509)', () => {
  it('places notes by `date:` when set to nothing, as before', async () => {
    ok(dir, 'call', 'saveView', view())
    ok(dir, 'run', 'view-views')
    expect(await until(days, (found) => found.length === 2, 15_000)).toEqual(['2026-11-02 Garden', 'none Roof Shed'])
  })

  it('places notes by the property it is saved with', async () => {
    ok(dir, 'call', 'saveView', view('due'))
    expect(await until(days, (found) => found.length === 3, 15_000)).toEqual([
      '2026-12-20 Garden',
      '2026-12-09 Roof',
      'none Shed'
    ])
  })

  it('is set from the builder, which offers the vault’s date properties', async () => {
    ok(dir, 'call', 'saveView', view())
    await until(days, (found) => found.length === 2, 15_000)
    ok(dir, 'eval', `${CONFIGURE}.click()`)
    const options = await until(
      () => ok(dir, 'eval', `[...(${DATES_FROM}?.options ?? [])].map((option) => option.value)`).value as string[],
      (found) => found.length > 0,
      10_000
    )
    expect(options).toEqual(['date', 'edited', 'due'])
    // React reads a select's change through the value's own setter, as a person's choice reaches it.
    ok(
      dir,
      'eval',
      `(() => { const select = ${DATES_FROM}
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, 'due')
        select.dispatchEvent(new Event('change', { bubbles: true })) })()`
    )
    expect(await until(days, (found) => found.length === 3, 15_000)).toEqual([
      '2026-12-20 Garden',
      '2026-12-09 Roof',
      'none Shed'
    ])
  })
})
