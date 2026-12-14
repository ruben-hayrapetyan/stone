/**
 * Notion's dates come in as dates (PROGRESS.md decision 502): `December 1, 2026` came in as those words, which views
 * sorted and filtered as words.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const exported = path.join(dir, 'exported')
const called = path.join(dir, 'called')

beforeAll(() => {
  writeVault(exported, {
    'Trip 0123456789abcdef0123456789abcdef.md':
      '# Trip\n\nStart: Dec 3, 2026\nMeeting: December 1, 2026 10:00 AM → 11:30 AM\nStatus: Booked\n\nPack.\n'
  })
  // A page exported on its own reads its properties (decision 501).
  writeVault(called, { 'Call 0123456789abcdef0123456789abcde1.md': '# Call\n\nDue: December 1, 2026 14:00\n\nRing.\n' })
  writeVault(vault, { 'Home.md': '# Home\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('a Notion page’s dates (decision 502)', () => {
  it('come in as days, a time and a range’s two ends kept', () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(exported))
    ok(dir, 'eval', "window.stone.importer.run('notion', 'Imported')")
    const note = fs.readFileSync(path.join(vault, 'Imported', 'Trip.md'), 'utf8')
    expect(note).toMatch(/^---\nstart: 2026-12-03\nmeeting: 2026-12-01T10:00 → 2026-12-01T11:30\nstatus: Booked\n---\n/)
  })
})

describe('a Notion date with a 24-hour time (third audit, import 10)', () => {
  it('comes in as a date and time', () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(called))
    ok(dir, 'eval', "window.stone.importer.run('notion', 'Imported')")
    const note = fs.readFileSync(path.join(vault, 'Imported', 'Call.md'), 'utf8')
    expect(note).toMatch(/^---\ndue: 2026-12-01T14:00\n---\n/)
  })
})
