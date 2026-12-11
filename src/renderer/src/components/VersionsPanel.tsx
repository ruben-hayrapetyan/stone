import { useEffect, useMemo, useState } from 'react'
import type { Backup, Snapshot } from '@shared/types'
import { useStone } from '../store'
import { editorFor } from '../editor/insert'
import { startComparing } from '../editor/compare'
import { IconHistory, IconRestore } from '../ui/icons'
import { sizeText } from '../lib/size-text'
import { versionLabel, versionsHeading } from '../lib/version-text'

/**
 * The Versions panel: earlier copies of the note in front, each one to look
 * at, compare with the note as it is (decision 99), or restore.
 */

/**
 * One row per version, not one per store. A save writes a rolling snapshot and
 * a permanent backup of the same text under the same id, so merging on the id
 * is what keeps every version from appearing twice — and it lets a version
 * whose snapshot has since rotated out still show up, on the strength of the
 * backup alone.
 */
interface Version {
  id: string
  savedAt: number
  size: number
  permanent: boolean
}

function mergeVersions(snapshots: Snapshot[], backups: Backup[]): Version[] {
  const byId = new Map<string, Version>()
  for (const snapshot of snapshots) {
    byId.set(snapshot.id, { ...snapshot, permanent: false })
  }
  for (const backup of backups) {
    byId.set(backup.id, { ...backup, permanent: true })
  }
  return [...byId.values()].sort((a, b) => b.savedAt - a.savedAt)
}

function readVersion(relPath: string, version: Version): Promise<string | null> {
  return version.permanent ? window.stone.backups.read(relPath, version.id) : window.stone.snapshots.read(relPath, version.id)
}


export function HistoryPanel() {
  const snapshots = useStone((s) => s.snapshots)
  const backups = useStone((s) => s.backups)
  const loadSnapshots = useStone((s) => s.loadSnapshots)
  const restoreSnapshot = useStone((s) => s.restoreSnapshot)
  const restoreBackup = useStone((s) => s.restoreBackup)
  const relPath = useStone((s) => s.activeRelPath)
  const [preview, setPreview] = useState<{ id: string; body: string } | null>(null)

  const compare = async (version: Version): Promise<void> => {
    if (!relPath) return
    const body = await readVersion(relPath, version)
    const view = editorFor(relPath)
    if (body !== null && view) startComparing(view, body, versionLabel(version.savedAt, Date.now()))
  }

  const versions = useMemo(() => mergeVersions(snapshots, backups), [snapshots, backups])

  useEffect(() => {
    void loadSnapshots()
    setPreview(null)
  }, [relPath, loadSnapshots])

  if (!relPath) return <p className="panel__empty">Open a note to see its history.</p>
  if (versions.length === 0) {
    return (
      <p className="panel__empty">
        Versions are kept each time a note is saved with different content. This one has no
        earlier copies yet.
      </p>
    )
  }

  return (
    <>
      <div className="panel__section eyebrow">{versionsHeading(versions.length)}</div>
      {versions.map((version) => (
        <div key={version.id} className="version">
          <button
            type="button"
            className="version__main"
            onClick={() => {
              if (preview?.id === version.id) {
                setPreview(null)
                return
              }
              void readVersion(relPath, version).then((body) => {
                if (body !== null) setPreview({ id: version.id, body })
              })
            }}
          >
            <b>{versionLabel(version.savedAt, Date.now())}</b>
            <span>
              {sizeText(version.size)}
              {version.permanent && (
                <span className="version__kept" data-tip="Kept for good: Stone never deletes this copy, as it does the oldest of the last 25 saves">
                  kept
                </span>
              )}
            </span>
          </button>
          <button
            type="button"
            className="btn btn--sm"
            data-tip="Show what changed since this version, in the note"
            onClick={() => void compare(version)}
          >
            <IconHistory size={12} />
            Compare
          </button>
          <button
            type="button"
            className="btn btn--sm"
            data-tip="Replace the note with this version"
            onClick={() =>
              void (version.permanent ? restoreBackup(version.id) : restoreSnapshot(version.id))
            }
          >
            <IconRestore size={12} />
            Restore
          </button>
          {preview?.id === version.id && <pre className="version__preview">{preview.body}</pre>}
        </div>
      ))}
    </>
  )
}
