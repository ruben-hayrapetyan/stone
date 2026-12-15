/**
 * The local graph shows a note's neighbours, one link away at first, with a depth to widen it, and never more notes
 * than its ring can show (PROGRESS.md decision 653, the fourth audit's long-sessions 12). It was fixed at two links, so
 * every note two steps from an index note held the whole vault, drawn as one white disc.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  const notes: Record<string, string> = { 'Note.md': '# Note\n\nSee [[Hub]].\n' }
  notes['Hub.md'] = '# Hub\n\n' + Array.from({ length: 100 }, (_, i) => `- [[H${i}]]`).join('\n') + '\n'
  for (let i = 0; i < 100; i++) notes[`H${i}.md`] = `# H${i}\n`
  writeVault(vault, notes)
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const drawn = (): { nodes: number; note: string } =>
  evalIn(`({
    nodes: document.querySelectorAll('.localgraph .localgraph__node').length,
    note: document.querySelector('.localgraph__more')?.textContent ?? ''
  })`)

describe('the local graph of a note next to an index note (decision 653)', () => {
  it('shows the note’s own neighbours at first', async () => {
    ok(dir, 'call', 'openNote', '"Note.md"')
    ok(dir, 'run', 'show-local-graph')
    await until(drawn, (now) => now.nodes > 0, 10_000)
    expect(drawn().nodes).toBe(2)
  })

  it('reaches further at depth 2, showing as many as its ring holds and saying how many more there are', async () => {
    ok(dir, 'click', 'label=Notes up to 2 links away')
    await until(drawn, (now) => now.nodes > 2, 10_000)
    expect(drawn().nodes).toBe(61)
    expect(drawn().note).toBe('41 more notes not shown')
  })
})
