/**
 * The side panel in a narrow window (decision 122). The window can now be as
 * small as 600 by 400, where the sidebar, the panel and a note do not all fit,
 * so the panel folds to its rail of icons while there is no room and opens
 * again when there is. A panel the person closed stays closed.
 */

/** The width a note needs to be written in, with the gaps and the panel's rail around it. */
export const EDITOR_ROOM = 400

export function panelFits({ window, sidebar, panel }: { window: number; sidebar: number; panel: number }): boolean {
  return window - sidebar - panel >= EDITOR_ROOM
}

export interface PanelFold {
  open: boolean
  /** Folded because the window got too narrow, not by the person, so it opens again when there is room. */
  foldedForWidth: boolean
}

export function foldForWidth(state: PanelFold, fits: boolean): PanelFold {
  if (!fits && state.open) return { open: false, foldedForWidth: true }
  if (fits && state.foldedForWidth) return { open: true, foldedForWidth: false }
  return state
}
