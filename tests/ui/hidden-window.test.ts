/**
 * A hidden copy sits off every display (PROGRESS.md decision 111). Invisible
 * and click-through, it still floated in the middle of the screen, and the
 * user's own mouse passing over it reached its page: rows moved under the
 * palette's selection and hover previews began in the middle of a scenario.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok } from './ctl'

interface Rect {
  x: number
  y: number
  width: number
  height: number
}
interface Status {
  window: Rect | null
  displays: Rect[]
}

const { dir, vault } = newSession()

beforeAll(() => {
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

describe('a hidden copy of Stone', () => {
  it('lies off every display, where the pointer cannot reach it', () => {
    const status = ok(dir, 'status') as Status
    expect(status.displays.length).toBeGreaterThan(0)
    expect(status.window).toMatchObject({ width: 1280, height: 820 })
    for (const display of status.displays) expect(overlaps(status.window!, display)).toBe(false)
  })

  it('still draws, so screenshots and the snapshot show the page', () => {
    const shot = ok(dir, 'shot') as { file: string }
    expect(shot.file).toMatch(/\.png$/)
    expect(ok(dir, 'snapshot').text).toContain('Welcome')
  })
})
