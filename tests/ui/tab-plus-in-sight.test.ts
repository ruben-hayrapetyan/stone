/**
 * The "+" for a new tab stays in sight with more tabs than fit, after the last tab in view, as Obsidian keeps it
 * (PROGRESS.md decision 673, the fourth audit's tabs-windows 19, first noted as nav 9). It scrolled with the tabs, so
 * with the last of 20 tabs in front the strip stopped 24 px short and "+" sat past its edge.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const names = Array.from({ length: 20 }, (_, i) => `Note ${String(i + 1).padStart(2, '0')}.md`)

interface Box { left: number; right: number; top: number; bottom: number }
interface Strip { strip: Box; plus: Box; active: Box; hit: string }

const strip = (): Strip =>
  ok(dir, 'eval', `(() => {
    const box = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom } }
    const tabs = document.querySelector('.tabstrip__tabs')
    const plus = tabs.querySelector('.tabstrip__new')
    const r = plus.getBoundingClientRect()
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    return {
      strip: box(tabs),
      plus: box(plus),
      active: box(tabs.querySelector('[role=tab][aria-selected=true]')),
      hit: hit?.closest('button')?.getAttribute('aria-label') ?? ''
    }
  })()`).value as Strip

const apart = (a: Box, b: Box): boolean => a.right <= b.left + 0.5 || b.right <= a.left + 0.5

beforeAll(async () => {
  writeVault(vault, Object.fromEntries(names.map((name) => [name, `# ${name}\n`])))
  ok(dir, 'launch', '--vault', vault)
  for (const name of names) ok(dir, 'call', 'openNote', JSON.stringify(name), '{"newTab":true,"keep":true}')
  await until(() => ok(dir, 'state').activeRelPath as string, (rel) => rel === names[19])
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('the "+" for a new tab with 20 tabs (decision 673)', () => {
  it('is in sight and clickable with the last tab in front, and not over it', async () => {
    await new Promise((resolve) => setTimeout(resolve, 300))
    const { strip: box, plus, active, hit } = strip()
    expect(plus.left).toBeGreaterThanOrEqual(box.left)
    expect(plus.right).toBeLessThanOrEqual(box.right + 0.5)
    expect(apart(plus, active)).toBe(true)
    expect(hit).toBe('New note in a new tab')
  })

  it('is in sight and clickable with the first tab in front and the rest past the edge', async () => {
    ok(dir, 'call', 'focusTab', '0', '0')
    await new Promise((resolve) => setTimeout(resolve, 300))
    const { strip: box, plus, active, hit } = strip()
    expect(plus.right).toBeLessThanOrEqual(box.right + 0.5)
    expect(apart(plus, active)).toBe(true)
    expect(hit).toBe('New note in a new tab')
  })
})
