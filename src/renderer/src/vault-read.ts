import type { NoteMeta, PropertyDef, RelationEdge } from '@shared/types'
import { coalesce } from './lib/coalesce'
import { reloadOpenNote } from './outside-change'
import { isDocTarget, useStone } from './store'

/** The vault read into the window: its notes, tasks, tags and the rest, and the backlinks of the note in front. */
async function readVaultIn(): Promise<void> {
  const [notes, tasks, stats, tags, activity, folders, properties, relations, templates] = await Promise.all([
    window.stone.notes.list(),
    window.stone.tasks.all(),
    window.stone.vault.stats(),
    window.stone.vault.tags(),
    window.stone.vault.activity(),
    window.stone.folders.list().catch(() => [] as string[]),
    window.stone.vault.properties().catch(() => [] as PropertyDef[]),
    window.stone.vault.relations().catch(() => [] as RelationEdge[]),
    window.stone.templates.list().catch(() => [] as NoteMeta[])
  ])
  useStone.setState({ notes, tasks, stats, tags, activity, folders, properties, relations, templates })

  const active = useStone.getState().activeRelPath
  // A document can be the active tab, and it has no note metadata to refresh.
  if (active && !isDocTarget(active)) {
    const backlinks = await window.stone.notes.backlinks(active)
    useStone.setState({ backlinks })
    await reloadOpenNote(active)
  }
}

/**
 * One read at a time: every note changed outside Stone asks for one, and 500 at once read the vault 500 times and
 * crashed the window (decision 616).
 */
export const readVault = coalesce(readVaultIn)
