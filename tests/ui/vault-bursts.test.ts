/**
 * Many notes changed at once by another program, as a sync or a branch switch changes them, and a folder of hundreds
 * of notes renamed, in a large vault (PROGRESS.md decision 616, the fourth audit's long-sessions 1 and 2). Each changed
 * note read the whole vault into the window again and rebuilt every backlink in main, and a folder rename read every
 * note again before it answered: the window stopped answering for tens of seconds, then crashed and was reloaded.
 * The page here times its own frames and a round trip to main all along, and marks itself, so a reload shows.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, KEYS, newSession, ok, until } from './ctl'

const { dir, vault } = newSession()
const NOTES = 3000
const BURST = 400
const notePath = (i: number): string => `Area ${i % 10}/Topic ${i % 3}/Note ${i}.md`

beforeAll(() => {
  fs.writeFileSync(path.join(vault, 'Hub.md'), '# Hub\n')
  fs.writeFileSync(path.join(vault, 'Draft.md'), '# Draft\n\nWords.\n')
  for (let i = 0; i < NOTES; i++) {
    fs.mkdirSync(path.dirname(path.join(vault, notePath(i))), { recursive: true })
    const links = `[[Note ${(i + 1) % NOTES}]] and [[Note ${(i + 7) % NOTES}]]`
    fs.writeFileSync(path.join(vault, notePath(i)), `---\ntags: [t${i % 20}]\n---\n# Note ${i}\n\n${links}.\n`)
  }
  ok(dir, 'launch', '--vault', vault)
}, 180_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const state = () => ok(dir, 'state')
/** How many notes the window lists under a path's start; the list itself is too long to pass back. */
const listed = (start: string): number =>
  ok(
    dir,
    'eval',
    `window.__stoneControl.invoke('state', [['notes']])
       .then((reply) => reply.value.notes.filter((note) => note.relPath.startsWith(${JSON.stringify(start)})).length)`
  ).value
const crashed = (): string[] =>
  state().toasts.map((toast: { message: string }) => toast.message).filter((message: string) => /crashed/.test(message))

/** The page's longest frame and longest round trip to main from now on, and a mark a reload would wipe. */
function startTiming(): void {
  ok(
    dir,
    'eval',
    `const t = (window.__burst = { frame: 0, main: 0, stop: false });
     let last = performance.now();
     t.timer = setInterval(() => {
       const now = performance.now();
       t.frame = Math.max(t.frame, now - last);
       last = now;
     }, 50);
     (async () => {
       while (!t.stop) {
         const sent = performance.now();
         await window.stone.notes.hash('No such note.md');
         t.main = Math.max(t.main, performance.now() - sent);
         await new Promise((done) => setTimeout(done, 50));
       }
     })();
     1`
  )
}

/** What was timed, or null when the page was reloaded meanwhile. */
function stopTiming(): { frame: number; main: number } | null {
  return ok(
    dir,
    'eval',
    `const t = window.__burst;
     if (!t) null;
     else { t.stop = true; clearInterval(t.timer); ({ frame: t.frame, main: t.main }) }`
  ).value
}

describe('many notes changed at once by another program (decision 616)', () => {
  it('keeps the window answering and typing, and shows every change once they settle', async () => {
    ok(dir, 'call', 'openNote', '"Draft.md"')
    ok(dir, 'run', 'show-links')
    await until(() => state().activeRelPath, (open) => open === 'Draft.md', 10_000)
    ok(dir, 'click', 'css=.note[data-focused="true"] .cm-content')
    ok(dir, 'press', KEYS.docEnd)
    startTiming()
    for (let i = 0; i < BURST; i++) fs.appendFileSync(path.join(vault, notePath(i)), '\nLinks to [[Hub]].\n')
    ok(dir, 'type', ' TYPEDDURINGBURST')
    await until(
      () => ok(dir, 'eval', `window.stone.notes.backlinks('Hub.md').then((notes) => notes.length)`).value,
      (count) => count === BURST,
      120_000
    )
    await until(
      () => fs.readFileSync(path.join(vault, 'Draft.md'), 'utf8'),
      (text) => text.includes('TYPEDDURINGBURST'),
      30_000
    )
    const timed = stopTiming()
    expect(crashed()).toEqual([])
    expect(timed).not.toBeNull()
    expect(timed!.frame).toBeLessThan(2000)
    expect(timed!.main).toBeLessThan(2000)
    expect(listed('Area ')).toBe(NOTES)
  }, 240_000)
})

describe('a folder of hundreds of notes renamed (decision 616)', () => {
  it('answers in seconds, the window answering throughout, and lists the notes under the new name', async () => {
    startTiming()
    const began = Date.now()
    ok(dir, 'call', 'renameFolder', '"Area 7"', '"Area 7 renamed"')
    const took = Date.now() - began
    await until(
      () => listed('Area 7 renamed/'),
      (count) => count === NOTES / 10,
      60_000
    )
    // The watcher's reports of the move come after it answers.
    await new Promise((done) => setTimeout(done, 2000))
    const timed = stopTiming()
    expect(crashed()).toEqual([])
    expect(timed).not.toBeNull()
    expect(took).toBeLessThan(5000)
    expect(timed!.frame).toBeLessThan(2000)
    expect(timed!.main).toBeLessThan(2000)
    expect(listed('Area 7/')).toBe(0)
  }, 240_000)
})
