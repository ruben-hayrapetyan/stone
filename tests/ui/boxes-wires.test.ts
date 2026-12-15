/**
 * A variable's arrow in a `boxes` figure reaches its own object visibly, passing under an object between rather than
 * through it (PROGRESS.md decision 648, the fourth audit's figures-outputs 12). `b -> o2` ran straight through the
 * first Node and out of its corner, so `b` read as pointing at the first Node, with three arrows into it.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const SOURCE = 'a -> o1\nb -> o2\nc -> o1\n\no1 Node:\n  v: 1\n  next -> o2\no2 Node:\n  v: 2\n  next: null'

beforeAll(() => {
  writeVault(vault, { 'Boxes.md': `# Boxes\n\n\`\`\`boxes\n${SOURCE}\n\`\`\`\n\nEnd.\n` })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

interface Drawn {
  boxes: { x: number; y: number; w: number; h: number }[]
  /** Each wire as points along it, in the figure's own units. */
  wires: { x: number; y: number }[][]
}

/** The figure's object boxes and its wires, read from the SVG as drawn. */
const drawn = (): Drawn =>
  ok(
    dir,
    'eval',
    `(() => {
      const figure = document.querySelector('.cm-embed--viz-boxes svg')
      if (!figure) return { boxes: [], wires: [] }
      const boxes = [...figure.querySelectorAll('rect.viz-box__shape')]
        .map((r) => r.getBBox()).map(({ x, y, width, height }) => ({ x, y, w: width, h: height }))
      const wires = [...figure.querySelectorAll('path.viz-wire')].map((p) => {
        const length = p.getTotalLength()
        return Array.from({ length: 41 }, (_, i) => p.getPointAtLength((length * i) / 40)).map(({ x, y }) => ({ x, y }))
      })
      return { boxes, wires }
    })()`
  ).value as Drawn

/** Whether a point lies well inside a box, not on its edge where a wire leaves or arrives. */
const inside = (p: { x: number; y: number }, b: Drawn['boxes'][number]): boolean =>
  p.x > b.x + 3 && p.x < b.x + b.w - 3 && p.y > b.y + 3 && p.y < b.y + b.h - 3

describe('a boxes figure’s arrows (decision 648)', () => {
  it('runs no wire through the inside of a box, so each reaches its own object visibly', async () => {
    ok(dir, 'call', 'openNote', '"Boxes.md"')
    const figure = await until(drawn, (now) => now.wires.length >= 4, 10_000)
    // A wire starts in the middle of the box it leaves and ends on the edge of the one it points at; those are its own.
    const near = (p: { x: number; y: number }, b: Drawn['boxes'][number]): boolean =>
      p.x >= b.x - 3 && p.x <= b.x + b.w + 3 && p.y >= b.y - 3 && p.y <= b.y + b.h + 3
    const crossed = (points: Drawn['wires'][number], box: Drawn['boxes'][number]): boolean =>
      !near(points[0], box) && !near(points[points.length - 1], box) && points.some((p) => inside(p, box))
    const through = figure.wires.flatMap((points, w) =>
      figure.boxes.flatMap((box, b) => (crossed(points, box) ? [`wire ${w} through box ${b}`] : []))
    )
    expect(through).toEqual([])
  })
})
