import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { findMenuItem, listMenu, menuLabel, roleAction, type MenuNode } from '../../src/main/control/menu'

const item = (label: string, extra: Partial<MenuNode> = {}): MenuNode => ({ label, enabled: true, ...extra })
const submenu = (label: string, items: MenuNode[]): MenuNode => item(label, { submenu: { items } })

const MENU: MenuNode[] = [
  submenu('&File', [
    item('New &note'),
    item('', { type: 'separator' }),
    item('Close this tab', { enabled: false }),
    submenu('Open &Recent', [item('Clear Recent')])
  ]),
  submenu('&Edit', [item('&Undo'), item('Save && Close')]),
  submenu('&View', [item('Hidden thing', { visible: false }), item('Zoom In')])
]

describe('menuLabel', () => {
  it('drops the mnemonic marker', () => {
    expect(menuLabel('&File')).toBe('File')
    expect(menuLabel('New &note')).toBe('New note')
  })

  it('reads a doubled ampersand as a real one', () => {
    expect(menuLabel('Save && Close')).toBe('Save & Close')
    expect(menuLabel('&&&Go')).toBe('&Go')
  })

  it('leaves a label without ampersands alone', () => {
    expect(menuLabel('Zoom In')).toBe('Zoom In')
    expect(menuLabel('')).toBe('')
  })
})

describe('listMenu', () => {
  it('lists every clickable item by its path, as a person reads it', () => {
    expect(listMenu(MENU)).toEqual([
      { path: 'File > New note', enabled: true },
      { path: 'File > Close this tab', enabled: false },
      { path: 'File > Open Recent > Clear Recent', enabled: true },
      { path: 'Edit > Undo', enabled: true },
      { path: 'Edit > Save & Close', enabled: true },
      { path: 'View > Zoom In', enabled: true }
    ])
  })

  it('lists nothing for an empty menu', () => {
    expect(listMenu([])).toEqual([])
  })

  it('shows the chord an item answers to, when it has one', () => {
    const menu = [item('Close Window', { accelerator: 'CommandOrControl+Shift+W' }), item('Plain', { accelerator: null }), item('Empty', { accelerator: '' })]
    expect(listMenu(menu)).toEqual([
      { path: 'Close Window', enabled: true, accelerator: 'CommandOrControl+Shift+W' },
      { path: 'Plain', enabled: true },
      { path: 'Empty', enabled: true }
    ])
  })

  it('treats an item with no enabled flag as enabled, as Electron does', () => {
    expect(listMenu([{ label: 'Plain' }])).toEqual([{ path: 'Plain', enabled: true }])
  })
})

describe('findMenuItem', () => {
  it('finds an item without the mnemonic marker', () => {
    expect(findMenuItem(MENU, 'Edit > Undo')?.label).toBe('&Undo')
    expect(findMenuItem(MENU, 'File > Open Recent > Clear Recent')?.label).toBe('Clear Recent')
  })

  it('still finds it with the marker, as the old listing showed it', () => {
    expect(findMenuItem(MENU, '&Edit > &Undo')?.label).toBe('&Undo')
  })

  it('ignores case and the spacing around the separators', () => {
    expect(findMenuItem(MENU, 'file>new NOTE')?.label).toBe('New &note')
    expect(findMenuItem(MENU, '  File   >   New note ')?.label).toBe('New &note')
  })

  it('matches a real ampersand written once', () => {
    expect(findMenuItem(MENU, 'Edit > Save & Close')?.label).toBe('Save && Close')
  })

  it('finds nothing for a missing item, a submenu, a separator or a hidden item', () => {
    expect(findMenuItem(MENU, 'Edit > Redo')).toBeNull()
    expect(findMenuItem(MENU, 'File > Open Recent')).toBeNull()
    expect(findMenuItem(MENU, 'File > ')).toBeNull()
    expect(findMenuItem(MENU, 'View > Hidden thing')).toBeNull()
    expect(findMenuItem(MENU, 'Edit > Undo > More')).toBeNull()
    expect(findMenuItem(MENU, '')).toBeNull()
  })
})

const word = fc.stringMatching(/^[A-Za-z][A-Za-z ]{0,8}[A-Za-z]$/)

/** A label with a mnemonic marker before one of its letters, or none. */
const withMnemonic = (label: string): fc.Arbitrary<string> =>
  fc.integer({ min: -1, max: label.length - 1 }).map((at) => (at < 0 || label[at] === ' ' ? label : `${label.slice(0, at)}&${label.slice(at)}`))

const menuTree: fc.Arbitrary<MenuNode[]> = fc.letrec<{ items: MenuNode[]; node: MenuNode }>((tie) => ({
  items: fc
    .uniqueArray(fc.tuple(word, fc.boolean()), { maxLength: 4, selector: ([label]) => label.toLowerCase() })
    .chain((entries) =>
      fc.tuple(...entries.map(([label, enabled]) => fc.tuple(withMnemonic(label), fc.constant(enabled), tie('node'))))
    )
    .map((nodes) => nodes.map(([label, enabled, node]) => ({ ...node, label, enabled }))),
  node: fc.oneof(
    { depthSize: 'small', withCrossShrink: true },
    fc.constant<MenuNode>({ label: '' }),
    tie('items').map((items) => ({ label: '', submenu: { items } }))
  )
})).items

describe('menus, for any tree of uniquely named items', () => {
  it('find every listed path, and find the item listed there', () => {
    fc.assert(
      fc.property(menuTree, (menu) => {
        for (const { path, enabled } of listMenu(menu)) {
          const found = findMenuItem(menu, path)
          expect(found).not.toBeNull()
          expect(found!.submenu).toBeUndefined()
          expect(found!.enabled ?? true).toBe(enabled)
        }
      })
    )
  })

  it('list paths that carry no mnemonic markers', () => {
    fc.assert(
      fc.property(menuTree, (menu) => {
        for (const { path } of listMenu(menu)) expect(path).not.toContain('&')
      })
    )
  })
})

describe('roleAction', () => {
  it('performs window roles on the window, since macOS sends them only to the key window', () => {
    expect(roleAction('close')).toEqual({ on: 'window', method: 'close' })
    expect(roleAction('minimize')).toEqual({ on: 'window', method: 'minimize' })
  })

  it('performs editing and view roles on the page', () => {
    for (const role of ['undo', 'redo', 'cut', 'copy', 'paste', 'pasteAndMatchStyle', 'delete', 'selectAll', 'reload', 'forceReload', 'toggleDevTools']) {
      expect(roleAction(role)).toEqual({ on: 'page', method: role === 'forceReload' ? 'reloadIgnoringCache' : role })
    }
  })

  it('reads role names in any case, as Electron does', () => {
    expect(roleAction('selectall')).toEqual({ on: 'page', method: 'selectAll' })
    expect(roleAction('ZoomIn')).toEqual({ on: 'zoom', step: 0.5 })
  })

  it('zooms by half a level each way, and resets to none', () => {
    expect(roleAction('zoomIn')).toEqual({ on: 'zoom', step: 0.5 })
    expect(roleAction('zoomOut')).toEqual({ on: 'zoom', step: -0.5 })
    expect(roleAction('resetZoom')).toEqual({ on: 'zoom', step: null })
  })

  it('quits and hides through the app', () => {
    expect(roleAction('quit')).toEqual({ on: 'app', method: 'quit' })
    expect(roleAction('hide')).toEqual({ on: 'app', method: 'hide' })
  })

  it('knows no action for roles that are only menus or panels of the OS', () => {
    for (const role of ['windowMenu', 'services', 'about', 'front', 'shareMenu', 'recentDocuments', 'nonsense', 'constructor']) {
      expect(roleAction(role)).toBeNull()
    }
  })
})
