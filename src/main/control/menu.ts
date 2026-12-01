/**
 * The application menu as paths a person can type, such as `File > New note`.
 * Electron labels carry Windows-style mnemonics (`&File`), which nobody types.
 */

export interface MenuNode {
  label: string
  type?: string
  enabled?: boolean
  visible?: boolean
  accelerator?: string | null
  submenu?: { items: MenuNode[] } | null
}

/** A label as shown: `&` marks a mnemonic, and `&&` is a real ampersand. */
export function menuLabel(label: string): string {
  return label.replace(/&(&?)/g, '$1')
}

function normalised(text: string): string {
  return text.replace(/\s+/g, ' ').trim().toLowerCase()
}

/** A typed `&` may be a mnemonic copied from an old listing or a real ampersand, so both readings match. */
function matches(label: string, typed: string): boolean {
  const shownLabel = normalised(menuLabel(label))
  return shownLabel === normalised(typed) || shownLabel === normalised(menuLabel(typed))
}

function shown(items: MenuNode[]): MenuNode[] {
  return items.filter((item) => item.type !== 'separator' && item.visible !== false)
}

export function listMenu(items: MenuNode[], prefix: string[] = []): { path: string; enabled: boolean; accelerator?: string }[] {
  return shown(items).flatMap((item) => {
    const here = [...prefix, menuLabel(item.label)]
    if (item.submenu) return listMenu(item.submenu.items, here)
    return [{ path: here.join(' > '), enabled: item.enabled ?? true, ...(item.accelerator ? { accelerator: item.accelerator } : {}) }]
  })
}

/** The clickable item a path names, matched without regard to case, spacing or mnemonics. */
export function findMenuItem(items: MenuNode[], path: string): MenuNode | null {
  const [head, ...rest] = path.split('>')
  const item = shown(items).find((candidate) => matches(candidate.label, head))
  if (!item) return null
  if (rest.length === 0) return item.submenu ? null : item
  return item.submenu ? findMenuItem(item.submenu.items, rest.join('>')) : null
}

export type RoleAction =
  | { on: 'window'; method: 'close' | 'minimize' }
  | { on: 'page'; method: string }
  | { on: 'zoom'; step: number | null }
  | { on: 'app'; method: 'quit' | 'hide' }

const PAGE_ROLES = ['undo', 'redo', 'cut', 'copy', 'paste', 'pasteAndMatchStyle', 'delete', 'selectAll', 'reload', 'toggleDevTools']

const ROLE_ACTIONS: Record<string, RoleAction> = {
  close: { on: 'window', method: 'close' },
  minimize: { on: 'window', method: 'minimize' },
  ...Object.fromEntries(PAGE_ROLES.map((role) => [role.toLowerCase(), { on: 'page', method: role }])),
  forcereload: { on: 'page', method: 'reloadIgnoringCache' },
  zoomin: { on: 'zoom', step: 0.5 },
  zoomout: { on: 'zoom', step: -0.5 },
  resetzoom: { on: 'zoom', step: null },
  quit: { on: 'app', method: 'quit' },
  hide: { on: 'app', method: 'hide' }
}

/**
 * What a menu role does, so it can be done to a window that is not the key
 * window: on macOS Electron hands roles to the OS, which sends them only there.
 * Null for roles that are menus or panels of the OS itself.
 */
export function roleAction(role: string): RoleAction | null {
  const key = role.toLowerCase()
  return Object.hasOwn(ROLE_ACTIONS, key) ? ROLE_ACTIONS[key] : null
}
