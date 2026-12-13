/**
 * A closed tab follows its note when the note is renamed or moved, as an open tab does (PROGRESS.md decision 461). It
 * kept the old path, so Reopen closed tab found no such note, dropped the tab and opened nothing, where VS Code reopens
 * the file under its new name.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { movedClosedTabs } from '../../src/renderer/src/lib/retarget'
import type { ClosedTab } from '../../src/renderer/src/lib/tab-moves'
import { movePath } from '@shared/path-move'

const closed = (relPath: string, history = [relPath]): ClosedTab => ({
  relPath,
  paneId: 'pane-1',
  index: 0,
  history: history.map((place, line) => ({ relPath: place, line })),
  historyIndex: history.length - 1
})

describe('a closed tab, when a note moves (decision 461)', () => {
  it('names the note where it went', () => {
    const move = movePath({ kind: 'note', from: 'Fleeting.md', to: 'Lasting.md' })
    expect(movedClosedTabs([closed('Fleeting.md')], move)).toEqual([closed('Lasting.md')])
  })

  it('names every note inside a moved folder, in its history too', () => {
    const move = movePath({ kind: 'folder', from: 'Projects', to: 'Work' })
    const tab = closed('Projects/Site.md', ['Home.md', 'Projects/Plan.md', 'Projects/Site.md'])
    expect(movedClosedTabs([tab], move)).toEqual([closed('Work/Site.md', ['Home.md', 'Work/Plan.md', 'Work/Site.md'])])
  })

  it('keeps its pane, its place and its place in its history', () => {
    const tab = { ...closed('Fleeting.md', ['Home.md', 'Fleeting.md']), paneId: 'pane-2', index: 3, historyIndex: 0 }
    const [moved] = movedClosedTabs([tab], movePath({ kind: 'note', from: 'Fleeting.md', to: 'Lasting.md' }))
    expect(moved).toMatchObject({ paneId: 'pane-2', index: 3, historyIndex: 0 })
  })

  it('is left as it was when its note did not move, and the list too when none did', () => {
    const list = [closed('Home.md'), closed('Other.md')]
    const after = movedClosedTabs(list, movePath({ kind: 'note', from: 'Fleeting.md', to: 'Lasting.md' }))
    expect(after).toBe(list)
  })
})

describe('a closed tab, when a note moves, for any tabs and move', () => {
  it('names only notes the move gives', () => {
    const name = fc.constantFrom('A.md', 'B.md', 'F/A.md', 'F/G/B.md', 'Fx/A.md')
    const folder = fc.constantFrom('F', 'F/G', 'H', 'F/I')
    const move = fc.oneof(
      fc.record({ kind: fc.constant('note' as const), from: name, to: name }),
      fc.record({ kind: fc.constant('folder' as const), from: folder, to: folder })
    )
    const histories = fc.array(fc.array(name, { minLength: 1, maxLength: 3 }), { maxLength: 4 })
    fc.assert(
      fc.property(histories, move, (lists, how) => {
        const list = lists.map((history) => closed(history[history.length - 1], history))
        const moving = movePath(how)
        const after = movedClosedTabs(list, moving)
        expect(after.map((tab) => tab.relPath)).toEqual(list.map((tab) => moving(tab.relPath)))
        expect(after.map((tab) => tab.history.map((place) => place.relPath))).toEqual(
          list.map((tab) => tab.history.map((place) => moving(place.relPath)))
        )
      })
    )
  })
})
