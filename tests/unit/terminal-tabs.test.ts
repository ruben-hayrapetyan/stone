import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { PANEL_MIN, EDITOR_MIN, gridSize, nearestFolder, nextActive, panelHeight, shellFor, tabName, tabToFocus, terminalCwd } from '@shared/terminal-tabs'

describe('terminalCwd', () => {
  it('opens in the vault folder, or in the folder of the note asked about', () => {
    expect(terminalCwd('/v', null)).toBe('/v')
    expect(terminalCwd('/v', 'Top.md')).toBe('/v')
    expect(terminalCwd('/v/', 'Projects/Alpha/Plan.md')).toBe('/v/Projects/Alpha')
  })
})

describe('nearestFolder (decision 168)', () => {
  const there = (...folders: string[]) => (dir: string): boolean => folders.includes(dir)

  it('is the folder asked for while it is there, and else the nearest one above it that is', () => {
    expect(nearestFolder('/v/Notes', there('/v/Notes', '/v'))).toBe('/v/Notes')
    expect(nearestFolder('/v/Notes/Gone/Deeper', there('/v/Notes', '/v'))).toBe('/v/Notes')
    expect(nearestFolder('/v/Gone/', there('/v'))).toBe('/v')
    expect(nearestFolder('C:\\v\\Gone', there('C:\\v'))).toBe('C:\\v')
  })

  it('is null when no folder on the way up is there', () => {
    expect(nearestFolder('/gone/too', there())).toBeNull()
  })
})

describe('nearestFolder, for any folders still there', () => {
  it('is the deepest of the folder and those above it that is there', () => {
    const part = fc.constantFrom('a', 'b', 'c')
    fc.assert(
      fc.property(fc.array(part, { minLength: 1, maxLength: 5 }), fc.array(fc.boolean(), { minLength: 5, maxLength: 5 }), (parts, kept) => {
        const chain = parts.map((_, i) => `/${parts.slice(0, i + 1).join('/')}`)
        const present = chain.filter((_, i) => kept[i])
        expect(nearestFolder(chain.at(-1)!, (dir) => present.includes(dir))).toBe(present.at(-1) ?? null)
      })
    )
  })
})

describe('shellFor', () => {
  it('starts the user’s own shell as a login shell, so it finds what their profile puts on the path', () => {
    expect(shellFor({ SHELL: '/opt/homebrew/bin/fish' }, 'darwin')).toEqual({ file: '/opt/homebrew/bin/fish', args: ['-l'] })
  })

  it('falls back to the system’s shell when none is named', () => {
    expect(shellFor({}, 'darwin')).toEqual({ file: '/bin/zsh', args: ['-l'] })
    expect(shellFor({ SHELL: ' ' }, 'linux')).toEqual({ file: '/bin/bash', args: ['-l'] })
  })

  it('starts the command prompt on Windows', () => {
    expect(shellFor({ COMSPEC: 'C:\\Windows\\system32\\cmd.exe' }, 'win32')).toEqual({ file: 'C:\\Windows\\system32\\cmd.exe', args: [] })
    expect(shellFor({}, 'win32')).toEqual({ file: 'cmd.exe', args: [] })
  })
})

describe('tabName', () => {
  it('names a tab after its shell, numbering the ones after the first', () => {
    expect(tabName('/bin/zsh', [])).toBe('zsh')
    expect(tabName('/bin/zsh', ['zsh'])).toBe('zsh 2')
    expect(tabName('/bin/zsh', ['zsh', 'zsh 2', 'zsh 4'])).toBe('zsh 3')
    expect(tabName('C:\\Windows\\system32\\cmd.exe', [])).toBe('cmd')
  })
})

describe('gridSize', () => {
  it('fits as many whole characters as the panel holds', () => {
    expect(gridSize(800, 240, { width: 8, height: 17 })).toEqual({ cols: 100, rows: 14 })
    expect(gridSize(805, 250, { width: 8, height: 17 })).toEqual({ cols: 100, rows: 14 })
  })

  it('never gives a shell less than a sliver, even in a panel that is hidden or tiny', () => {
    expect(gridSize(0, 0, { width: 8, height: 17 })).toEqual({ cols: 2, rows: 1 })
    expect(gridSize(800, 240, { width: 0, height: 0 })).toEqual({ cols: 2, rows: 1 })
  })
})

describe('panelHeight', () => {
  it('is the height asked for while the editor keeps its room (decision 163)', () => {
    expect(panelHeight(260, 800)).toBe(260)
  })

  it('leaves the editor its least height when more is asked for, as a drag to the top does', () => {
    expect(panelHeight(812, 820)).toBe(820 - EDITOR_MIN)
  })

  it('shrinks in a short window, but not below its own least height', () => {
    expect(panelHeight(260, 340)).toBe(340 - EDITOR_MIN)
    expect(panelHeight(260, 150)).toBe(PANEL_MIN)
    expect(panelHeight(10, 800)).toBe(PANEL_MIN)
  })
})

describe('tabToFocus (decision 175)', () => {
  it('moves to the next tab on the right arrow and the one before on the left, round from the ends', () => {
    expect(tabToFocus(0, 3, 'ArrowRight')).toBe(1)
    expect(tabToFocus(2, 3, 'ArrowRight')).toBe(0)
    expect(tabToFocus(1, 3, 'ArrowLeft')).toBe(0)
    expect(tabToFocus(0, 3, 'ArrowLeft')).toBe(2)
  })

  it('goes to the first tab on Home and the last on End', () => {
    expect(tabToFocus(1, 3, 'Home')).toBe(0)
    expect(tabToFocus(1, 3, 'End')).toBe(2)
  })

  it('leaves other keys to the tab', () => {
    expect(tabToFocus(1, 3, 'Enter')).toBeNull()
    expect(tabToFocus(1, 3, 'ArrowDown')).toBeNull()
  })
})

describe('tabToFocus, for any row of tabs', () => {
  it('lands on a tab, and a step right undoes a step left', () => {
    const place = fc.integer({ min: 1, max: 20 }).chain((count) => fc.tuple(fc.nat({ max: count - 1 }), fc.constant(count)))
    fc.assert(
      fc.property(place, fc.constantFrom('ArrowRight', 'ArrowLeft', 'Home', 'End'), ([index, count], key) => {
        const to = tabToFocus(index, count, key)!
        expect(to).toBeGreaterThanOrEqual(0)
        expect(to).toBeLessThan(count)
        expect(tabToFocus(tabToFocus(index, count, 'ArrowLeft')!, count, 'ArrowRight')).toBe(index)
      })
    )
  })
})

describe('nextActive', () => {
  it('keeps the tab in front when another one closes', () => {
    expect(nextActive(['a', 'b', 'c'], 'c', 'a')).toBe('a')
  })

  it('moves to the tab after the one closing, or before it when it was last', () => {
    expect(nextActive(['a', 'b', 'c'], 'b', 'b')).toBe('c')
    expect(nextActive(['a', 'b', 'c'], 'c', 'c')).toBe('b')
  })

  it('has none in front when the last one closes', () => {
    expect(nextActive(['a'], 'a', 'a')).toBeNull()
  })
})

describe('panelHeight, for any height and room', () => {
  it('stays between its own least height and what leaves the editor its room, when there is room for both', () => {
    fc.assert(
      fc.property(fc.integer({ min: -100, max: 3000 }), fc.integer({ min: PANEL_MIN + EDITOR_MIN, max: 3000 }), (wanted, room) => {
        const height = panelHeight(wanted, room)
        expect(height).toBeGreaterThanOrEqual(PANEL_MIN)
        expect(room - height).toBeGreaterThanOrEqual(EDITOR_MIN)
      })
    )
  })
})

describe('terminal tabs, for any panel and names', () => {
  it('fits a grid that never spills out of the panel', () => {
    fc.assert(
      fc.property(fc.nat(4000), fc.nat(3000), fc.integer({ min: 1, max: 40 }), fc.integer({ min: 1, max: 60 }), (width, height, cw, ch) => {
        const { cols, rows } = gridSize(width, height, { width: cw, height: ch })
        if (cols > 2) expect(cols * cw).toBeLessThanOrEqual(width)
        if (rows > 1) expect(rows * ch).toBeLessThanOrEqual(height)
      })
    )
  })

  it('never gives a new tab a name already taken', () => {
    fc.assert(
      fc.property(fc.uniqueArray(fc.constantFrom('zsh', 'zsh 2', 'zsh 3', 'zsh 5', 'bash')), (taken) => {
        expect(taken).not.toContain(tabName('/bin/zsh', taken))
      })
    )
  })
})
