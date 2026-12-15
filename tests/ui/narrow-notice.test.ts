/**
 * A note's notice keeps its words readable in a narrow split: its buttons go under the words when they do not fit beside
 * them (PROGRESS.md decision 672, the fourth audit's tabs-windows 18). In the fourth of four splits with the side panel
 * open, "Save again" and "Close" were drawn over the words of "Deleted on disk", Close running past the notice's edge.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

interface Box { left: number; right: number; top: number; bottom: number }
interface Layout { words: Box; buttons: Box[]; notice: Box; overflow: number }

const layout = (): Layout =>
  ok(dir, 'eval', `(() => {
    const notice = document.querySelector('.note__deleted')
    const box = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom } }
    return {
      words: box(notice.querySelector('span')),
      buttons: [...notice.querySelectorAll('button')].map(box),
      notice: box(notice),
      overflow: notice.scrollWidth - notice.clientWidth
    }
  })()`).value as Layout

const overlaps = (a: Box, b: Box): boolean => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom

beforeAll(async () => {
  writeVault(vault, { 'A.md': '# A\n', 'B.md': '# B\n', 'C.md': '# C\n', 'Gone.md': '# Gone\n\nBody.\n' })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', '"A.md"')
  ok(dir, 'call', 'splitPane', '"right"', '"B.md"')
  ok(dir, 'call', 'splitPane', '"right"', '"C.md"')
  ok(dir, 'call', 'splitPane', '"right"', '"Gone.md"')
  if (!(ok(dir, 'eval', 'Boolean(document.querySelector(".panel"))').value as boolean)) ok(dir, 'run', 'toggle-panel')
  await until(() => ok(dir, 'state', 'panes').panes.length as number, (count) => count === 4)
  fs.unlinkSync(path.join(vault, 'Gone.md'))
  await until(() => ok(dir, 'eval', 'Boolean(document.querySelector(".note__deleted"))').value as boolean, Boolean, 8000)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('a deleted note’s notice in the fourth of four splits (decision 672)', () => {
  it('draws no button over its words, and none past its edge', () => {
    const { words, buttons, notice, overflow } = layout()
    expect(buttons).toHaveLength(2)
    for (const button of buttons) {
      expect(overlaps(button, words)).toBe(false)
      expect(button.right).toBeLessThanOrEqual(notice.right + 0.5)
    }
    expect(overflow).toBeLessThanOrEqual(0)
  })

  // The head's "Deleted on disk" was drawn over its folder, each wrapped onto two lines.
  it('keeps the split’s head to one row, its folder and its state apart', () => {
    const head = ok(dir, 'eval', `(() => {
      const head = document.querySelector('.note__deleted').closest('.note').querySelector('.note__head')
      const box = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom } }
      const lines = (el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight))
      const state = head.querySelector('.note__unsaved')
      return {
        narrow: head.dataset.narrow,
        head: box(head),
        crumbs: box(head.querySelector('.note__crumbs')),
        state: state && getComputedStyle(state).display !== 'none' ? box(state) : null,
        lines: [...head.querySelectorAll('.note__crumbs b, .note__unsaved')].map(lines),
        buttons: [...head.querySelectorAll('button')].map(box)
      }
    })()`).value as { narrow: string; head: Box; crumbs: Box; state: Box | null; lines: number[]; buttons: Box[] }
    // A split whose note was read after it was drawn never measured its head, so it kept the wide one.
    expect(head.narrow).toBe('true')
    if (head.state) expect(overlaps(head.crumbs, head.state)).toBe(false)
    expect(head.lines.every((count) => count <= 1)).toBe(true)
    for (const button of head.buttons) expect(button.right).toBeLessThanOrEqual(head.head.right + 0.5)
  })

  // The page's "Add icon" and "Add cover", hidden until hovered, ran past a narrow split and scrolled it sideways.
  it('does not scroll the narrow split sideways', () => {
    const wider = ok(dir, 'eval', `[...document.querySelectorAll('.note__scroll')]
      .map((scroll) => scroll.scrollWidth - scroll.clientWidth)`).value as number[]
    expect(wider).toHaveLength(4)
    expect(wider.every((extra) => extra <= 0)).toBe(true)
  })
})
