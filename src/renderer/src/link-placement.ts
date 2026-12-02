import { useStone, type OpenOpts } from './store'
import type { LinkOpen } from './lib/link-open'

/** Where a followed link opens: in place, a kept new tab, or the same move in a split made beside. */
export function linkPlacement(how: LinkOpen): OpenOpts {
  if (how === 'tab') return { newTab: true, keep: true }
  if (how === 'split') {
    useStone.getState().splitPane()
    return { pane: useStone.getState().activePane, inPlace: true }
  }
  return { inPlace: true }
}
