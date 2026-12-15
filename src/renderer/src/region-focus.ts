import { nextRegion, REGIONS, type Region } from './lib/focus-regions'
import { focusPaneEditor } from './lib/pane-focus'
import { isDocTarget, useStone } from './store'

/**
 * F6 and the focus commands on the page itself (decision 125): which region the
 * keyboard is in, which are on screen, and where in each the keyboard lands.
 * The order is in lib/focus-regions.ts.
 */

const AREA: Record<Region, string> = {
  tree: '.sidebar',
  // The view in front: the notes view's panes, or the one card the boards, views, library and trash are drawn in
  // (decision 635).
  note: '.panes, .pane__card',
  terminal: '.terminal-panel:not([hidden])',
  panel: '.inspector:not(.inspector--collapsed) .inspector__body',
  status: '.status-bar'
}

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])'

const shown = (selector: string): boolean => {
  const element = document.querySelector(selector)
  return element !== null && element.getBoundingClientRect().width > 0
}

function regionOf(element: Element | null): Region | null {
  return REGIONS.find((region) => element?.closest(AREA[region])) ?? null
}

/** Somewhere in the region to put the keyboard, once the region has drawn. */
function landingIn(region: Region): HTMLElement | null {
  const area = document.querySelector<HTMLElement>(AREA[region])
  if (!area) return null
  if (region === 'note' && area.matches('.panes')) {
    return area.querySelector<HTMLElement>(`.panes__pane[data-active="true"] .panes__body :is(${FOCUSABLE})`)
  }
  // The view's first control, or the view itself when it has none, as the trash has when empty.
  if (region === 'note') return area.querySelector<HTMLElement>(FOCUSABLE) ?? area
  // Past the panel's head, whose Close button took the next Enter (decision 635).
  if (region === 'panel') {
    const content = area.querySelector<HTMLElement>('.inspector__scroll')
    return content?.querySelector<HTMLElement>(FOCUSABLE) ?? content
  }
  if (region === 'tree') {
    // The open note's row, as VS Code's explorer does, else the row the tree keeps in the tab order.
    return (
      area.querySelector<HTMLElement>('.sidebar__list [data-treerow][aria-current="true"]') ??
      area.querySelector<HTMLElement>('.sidebar__list [data-treerow][tabindex="0"]') ??
      area.querySelector<HTMLElement>(FOCUSABLE)
    )
  }
  if (region === 'terminal') return area.querySelector<HTMLElement>('.terminal-panel__tab[aria-selected="true"]')
  return area.querySelector<HTMLElement>(FOCUSABLE)
}

/** A region that is folded away comes out first, as VS Code opens a view it is asked to focus. */
function bringOut(region: Region): void {
  const state = useStone.getState()
  if (region === 'tree' && !state.sidebarOpen) state.toggleSidebar()
  if (region === 'panel' && !state.panelOpen) state.togglePanel()
}

const WAIT_FRAMES = 30

export function focusRegion(region: Region): void {
  bringOut(region)
  const { activePane, activeRelPath, view } = useStone.getState()
  if (region === 'note' && view === 'notes' && activeRelPath && !isDocTarget(activeRelPath)) {
    focusPaneEditor(activePane, activeRelPath)
    return
  }
  let frames = 0
  const attempt = (): void => {
    const landing = landingIn(region)
    if (landing) landing.focus()
    else if (++frames < WAIT_FRAMES) requestAnimationFrame(attempt)
  }
  attempt()
}

/**
 * The keys into the editor of the tab or split a command or a click brought to front, as in VS Code, unless they are
 * in another region, the tree, the terminal, the panel or the status bar, where they stay. Next and Previous tab, ⌘W,
 * ⌘⇧T, a click on a tab, a tab dragged to another split and Split the editor left them on the page or the tab's label,
 * or in the old split, and what was typed next went nowhere or into the note behind (decision 620).
 */
export function keysToFront(): void {
  const region = regionOf(document.activeElement)
  if (region !== null && region !== 'note') return
  // Once the panes have drawn: a split put before the one with the keys moves it along, and the old one matched.
  requestAnimationFrame(() => {
    const { activePane, activeRelPath } = useStone.getState()
    if (activeRelPath && !isDocTarget(activeRelPath)) focusPaneEditor(activePane, activeRelPath)
  })
}

export function focusNextRegion(backwards: boolean): void {
  const onScreen = REGIONS.filter((region) => shown(AREA[region]))
  const next = nextRegion(regionOf(document.activeElement), onScreen, backwards)
  if (next) focusRegion(next)
}
