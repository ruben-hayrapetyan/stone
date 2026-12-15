import fc from 'fast-check'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createLayoutKeeper, readLayout, writeLayout } from '../../src/main/layouts'

let root: string
let file: string
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-layouts-'))
  file = path.join(root, 'layouts.json')
})
afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

const layout = { version: 1, activePane: 0, panes: [{ size: 1, active: 0, tabs: [{ relPath: 'A.md', preview: false }] }] }

describe('the saved layouts of vaults', () => {
  it('has nothing for a vault before anything is saved', () => {
    expect(readLayout(file, '/notes/work')).toBeNull()
  })

  it('gives back the layout saved for a vault', () => {
    writeLayout(file, '/notes/work', layout)
    expect(readLayout(file, '/notes/work')).toEqual(layout)
  })

  it('keeps each vault’s layout apart, and a later save replaces only that vault’s', () => {
    const other = { ...layout, activePane: 0, panes: [] }
    writeLayout(file, '/notes/work', layout)
    writeLayout(file, '/notes/home', other)
    writeLayout(file, '/notes/work', other)
    expect(readLayout(file, '/notes/work')).toEqual(other)
    expect(readLayout(file, '/notes/home')).toEqual(other)
  })

  it('reads a damaged file as nothing saved, and the next save starts it afresh', () => {
    fs.writeFileSync(file, '{ not json')
    expect(readLayout(file, '/notes/work')).toBeNull()
    writeLayout(file, '/notes/work', layout)
    expect(readLayout(file, '/notes/work')).toEqual(layout)
  })

  it('reads a file that holds something other than a map of vaults as nothing saved', () => {
    for (const text of ['[1,2]', '"x"', 'null']) {
      fs.writeFileSync(file, text)
      expect(readLayout(file, '/notes/work')).toBeNull()
      writeLayout(file, '/notes/work', layout)
      expect(readLayout(file, '/notes/work')).toEqual(layout)
    }
  })

  it('leaves no half-written file behind, writing beside it and moving it into place', () => {
    writeLayout(file, '/notes/work', layout)
    expect(fs.readdirSync(root)).toEqual(['layouts.json'])
  })

  it('creates the folder it is kept in when that does not exist yet', () => {
    const nested = path.join(root, 'fresh', 'layouts.json')
    writeLayout(nested, '/notes/work', layout)
    expect(readLayout(nested, '/notes/work')).toEqual(layout)
  })
})

describe('the layouts of windows on one vault (decision 624)', () => {
  const twoTabs = { ...layout, panes: [{ size: 1, active: 0, tabs: [{ relPath: 'A.md' }, { relPath: 'B.md' }] }] }
  const home = { ...layout, panes: [{ size: 1, active: 0, tabs: [{ relPath: 'Home.md' }] }] }

  it('are saved as they change, as before', () => {
    const keeper = createLayoutKeeper(() => file)
    keeper.write(1, '/notes/work', twoTabs)
    expect(readLayout(file, '/notes/work')).toEqual(twoTabs)
  })

  it('leave the vault with the layout of the window closed last, not of the one that changed last', () => {
    const keeper = createLayoutKeeper(() => file)
    keeper.write(1, '/notes/work', twoTabs)
    keeper.write(2, '/notes/work', home)
    keeper.closed(2, '/notes/work')
    keeper.closed(1, '/notes/work')
    expect(readLayout(file, '/notes/work')).toEqual(twoTabs)
  })

  it('write nothing for a vault the closing window has since left', () => {
    const keeper = createLayoutKeeper(() => file)
    keeper.write(1, '/notes/work', twoTabs)
    keeper.write(2, '/notes/work', home)
    keeper.closed(1, '/notes/home')
    expect(readLayout(file, '/notes/work')).toEqual(home)
  })

  it('write nothing for a window that saved none, or one already closed', () => {
    const keeper = createLayoutKeeper(() => file)
    keeper.closed(3, '/notes/work')
    expect(readLayout(file, '/notes/work')).toBeNull()
    keeper.write(1, '/notes/work', twoTabs)
    keeper.closed(1, '/notes/work')
    keeper.write(2, '/notes/work', home)
    keeper.closed(1, '/notes/work')
    expect(readLayout(file, '/notes/work')).toEqual(home)
  })
})

describe('the saved layouts, for any vaults and saves', () => {
  it('gives back for each vault the last layout saved for it', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(fc.constantFrom('/a', '/b', '/c d', '/ü'), fc.nat(5)), { maxLength: 12 }), (saves) => {
        fs.rmSync(file, { force: true })
        const last = new Map<string, number>()
        for (const [vault, n] of saves) {
          writeLayout(file, vault, { activePane: n })
          last.set(vault, n)
        }
        for (const vault of ['/a', '/b', '/c d', '/ü']) {
          expect(readLayout(file, vault)).toEqual(last.has(vault) ? { activePane: last.get(vault) } : null)
        }
      })
    )
  })
})
