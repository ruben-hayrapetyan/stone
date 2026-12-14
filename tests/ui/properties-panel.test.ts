/**
 * The Properties panel keeps what is typed (PROGRESS.md decision 177). Each key
 * wrote the value and the field then showed it read back from the note, trimmed,
 * so a space or a comma typed at the end vanished: "in progress" became
 * "inprogress" and a second item could not be added to a list. A cleared value
 * removed the property, a value such as "Note: see x" went in unquoted, the x
 * on a list of `- ` items left the items behind, and naming a new property left
 * the keyboard nowhere.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Plan.md': '---\nstatus: draft\npeople: [ann]\n---\n\n# Plan\n',
    'Team.md': '---\nlead: cy\npeople:\n  - ann\n  - bob\nsource: web\n---\n\n# Team\n',
    'Bare.md': '# Bare\n',
    'Beta.md': '---\npriority: 10\n---\n\n# Beta\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const onDisk = (relPath: string) => (): string => fs.readFileSync(path.join(vault, relPath), 'utf8')
const field = (key: string): string => evalIn(`document.getElementById('prop-${key}')?.value ?? null`)
const focused = (): string => evalIn(`document.activeElement?.id ?? ''`)

async function showProperties(relPath: string): Promise<void> {
  ok(dir, 'call', 'openNote', JSON.stringify(relPath), '{"keep":true}')
  await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === relPath)
  if (!evalIn<boolean>(`document.querySelector('.props') !== null`)) ok(dir, 'run', 'properties')
  await until(() => evalIn<boolean>(`document.querySelector('.props') !== null`), Boolean)
}

async function typeInto(key: string, text: string, { clear = false } = {}): Promise<void> {
  ok(dir, 'click', `css=#prop-${key}`)
  await until(focused, (id) => id === `prop-${key}`)
  ok(dir, 'press', clear ? 'Mod+A' : 'End')
  if (clear) ok(dir, 'press', 'Backspace')
  if (text) ok(dir, 'type', text)
}

describe('the Properties panel', () => {
  it('keeps the spaces typed in a value', async () => {
    await showProperties('Plan.md')
    await typeInto('status', 'in progress', { clear: true })
    await until(onDisk('Plan.md'), (text) => text.includes('status: in progress\n'))
    expect(field('status')).toBe('in progress')
  })

  it('takes a second item typed into a list, comma and all', async () => {
    await typeInto('people', ', bob')
    await until(onDisk('Plan.md'), (text) => text.includes('people: [ann, bob]\n'))
    expect(field('people')).toBe('ann, bob')
  })

  it('quotes a value YAML would misread, and the panel stays', async () => {
    await typeInto('status', 'Note: see x', { clear: true })
    await until(onDisk('Plan.md'), (text) => text.includes("status: 'Note: see x'\n"))
    expect(field('status')).toBe('Note: see x')
    expect(evalIn<number>(`document.querySelectorAll('.props__row').length`)).toBe(2)
  })

  it('keeps a property whose value is cleared, until its x removes it', async () => {
    await typeInto('status', '', { clear: true })
    await until(onDisk('Plan.md'), (text) => /^status:\n/m.test(text))
    await typeInto('people', '', { clear: true })
    await until(onDisk('Plan.md'), (text) => text.includes('people: []\n'))
    expect(focused()).toBe('prop-people')
    expect(evalIn<string[]>(`[...document.querySelectorAll('.props__key')].map((k) => k.textContent)`)).toEqual(['status', 'people'])
  })

  it('removes a list of items with its x, items and all', async () => {
    await showProperties('Team.md')
    await until(() => evalIn<boolean>(`document.querySelector('[aria-label="Remove people"]') !== null`), Boolean)
    ok(dir, 'hover', 'css=.props__row:has([aria-label="Remove people"])')
    ok(dir, 'click', 'label=Remove people')
    await until(onDisk('Team.md'), (text) => !text.includes('people'))
    expect(onDisk('Team.md')()).toBe('---\nlead: cy\nsource: web\n---\n\n# Team\n')
  })

  it('puts the keyboard in the value of a property just named', async () => {
    await showProperties('Bare.md')
    ok(dir, 'click', 'text=Add a property')
    ok(dir, 'type', 'owner\n')
    await until(focused, (id) => id === 'prop-owner')
    ok(dir, 'type', 'me and you')
    await until(onDisk('Bare.md'), (text) => text.includes('owner: me and you\n'))
  })

  it('moves to a property the note has when it is named again, keeping it (third audit, canvas-views 17)', async () => {
    await showProperties('Beta.md')
    ok(dir, 'click', 'text=Add a property')
    ok(dir, 'type', 'priority\n')
    expect(await until(focused, (id) => id === 'prop-priority', 3000).catch(focused)).toBe('prop-priority')
    expect(field('priority')).toBe('10')
    expect(onDisk('Beta.md')()).toBe('---\npriority: 10\n---\n\n# Beta\n')
  })
})
