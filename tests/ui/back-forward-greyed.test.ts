/**
 * Back and Forward are greyed out with nowhere to go, as VS Code's are (PROGRESS.md decision 670, the fourth audit's
 * tabs-windows 17). Both were drawn at full strength in a new tab, and a click did nothing.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

/** Whether Back and Forward of the split in front can be pressed. */
const pressable = (): boolean[] =>
  ok(dir, 'eval', '[...document.querySelectorAll(".note[data-focused=true] .note__nav button")].map((b) => !b.disabled)')
    .value as boolean[]

beforeAll(() => {
  writeVault(vault, { 'A.md': '# A\n', 'B.md': '# B\n', 'C.md': '# C\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('Back and Forward (decision 670)', () => {
  it('are both greyed out in a new tab', async () => {
    ok(dir, 'call', 'openNote', '"A.md"', '{"newTab":true}')
    expect(await until(pressable, (both) => both.length === 2 && !both[0]).catch(pressable)).toEqual([false, false])
  })

  it('let Back be pressed once there is a note behind, and Forward once gone Back', async () => {
    ok(dir, 'call', 'openNote', '"B.md"', '{"inPlace":true}')
    expect(await until(pressable, (both) => both[0]).catch(pressable)).toEqual([true, false])
    ok(dir, 'click', 'label=Back')
    expect(await until(pressable, (both) => both[1]).catch(pressable)).toEqual([false, true])
  })

  it('grey Back out when every note behind has gone to the trash', async () => {
    ok(dir, 'click', 'label=Forward')
    ok(dir, 'call', 'deleteNote', '"A.md"', 'true')
    ok(dir, 'call', 'openNote', '"C.md"', '{"inPlace":true}')
    await until(() => ok(dir, 'state').activeRelPath as string, (rel) => rel === 'C.md')
    expect(pressable()[0]).toBe(true)
    ok(dir, 'call', 'deleteNote', '"B.md"', 'true')
    expect(await until(pressable, (both) => !both[0]).catch(pressable)).toEqual([false, false])
  })
})
