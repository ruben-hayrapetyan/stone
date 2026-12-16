/**
 * The start page keeps time while it is open: "1 min ago" grows, and past midnight a task due the day before is
 * overdue, without waiting for something in the vault to change (PROGRESS.md decision 693, the fourth audit's
 * long-sessions 13). The page worked its times out when the vault changed and at no other time, so a window left
 * open for days showed them wrong most of the time.
 *
 * The page reads the time every ten seconds, and when the window comes to the front; the scenario moves the page's
 * clock on and brings the window forward.
 */
import { statSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const pad = (n: number): string => String(n).padStart(2, '0')
const now = new Date()
const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
/** What the Recent list says of when Plans was written. */
const plansWhen = (): string =>
  evalIn(`[...document.querySelectorAll('[data-section="recent"] .start__row')]
    .find((row) => row.querySelector('.start__title').textContent === 'Plans')
    .querySelector('.start__when').textContent`)
const taskBadge = (): { text: string; overdue: boolean } =>
  evalIn(`(() => {
    const badge = document.querySelector('[data-section="today"] .task .badge')
    return { text: badge.textContent, overdue: badge.classList.contains('badge--overdue') }
  })()`)
/** Moves the page's clock on by `ms` from the real time, and brings the window to the front. */
const clockOn = (ms: number): void => {
  evalIn(`(() => {
    const Real = window.__realDate ?? Date
    window.__realDate = Real
    window.Date = class extends Real {
      constructor(...parts) { if (parts.length) super(...parts); else super(Real.now() + ${ms}) }
      static now() { return Real.now() + ${ms} }
    }
    window.dispatchEvent(new Event('focus'))
    return true
  })()`)
}

beforeAll(() => {
  writeVault(vault, { 'Plans.md': '# Plans\n', 'Bills.md': `# Bills\n\n- [ ] pay rent 📅 ${today}\n` })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'run', 'close-all-tabs')
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('the start page left open (decision 693)', () => {
  it('says how long ago a note was written as the minutes go by', async () => {
    expect(plansWhen()).toBe('just now')
    // Ten and a half minutes after Plans was written, which the page reads to the ten seconds.
    const written = statSync(join(vault, 'Plans.md')).mtimeMs
    clockOn(written + 10.5 * 60_000 - Date.now())
    expect(await until(plansWhen, (when) => when === '10 min ago').catch(plansWhen)).toBe('10 min ago')
  })

  it('marks a task due today overdue once the day has gone', async () => {
    expect(taskBadge()).toEqual({ text: 'Today', overdue: false })
    clockOn(24 * 3_600_000 + 60_000)
    expect(await until(taskBadge, (badge) => badge.overdue).catch(taskBadge)).toEqual({
      text: 'Yesterday',
      overdue: true
    })
  })
})
