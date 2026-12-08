import { useEffect, useState } from 'react'
import type { CloudTargetWithAdvice } from '../../../preload'
import { useStone } from '../store'
import { IconCloud, IconFolder, IconSpinner, StoneMark } from '../ui/icons'
import { describeError } from '../lib/errors'
import { vaultLabels } from '@shared/recent-vaults'

const ICON_FOR: Record<string, string> = {
  icloud: 'iCloud Drive',
  gdrive: 'Google Drive',
  dropbox: 'Dropbox',
  onedrive: 'OneDrive',
  local: 'This computer'
}

/**
 * First run. The one decision that matters is where the vault lives, so this
 * screen does nothing else — it finds the sync folders already on the machine
 * and offers to put a Stone vault inside one.
 */
export function Welcome() {
  const toast = useStone((s) => s.toast)
  const boot = useStone((s) => s.boot)
  const recentVaults = useStone((s) => s.settings?.recentVaults ?? [])
  const [targets, setTargets] = useState<CloudTargetWithAdvice[]>([])
  const [busy, setBusy] = useState(false)
  // The vault this window was to open and why it couldn't (decision 119); it used to fall through to here unsaid.
  const [problem, setProblem] = useState<{ vaultPath: string; message: string } | null>(null)

  useEffect(() => {
    void window.stone.vault
      .cloudTargets()
      .then(setTargets)
      .catch(() => setTargets([]))
    void window.stone.vault
      .currentPath()
      .then(({ problem }) => setProblem(problem))
      .catch(() => undefined)
  }, [])

  /** `create` for a sync folder's suggested vault, which may not exist yet. */
  const open = async (path: string, create = false): Promise<void> => {
    setBusy(true)
    try {
      await window.stone.vault.open(path, create)
      // `boot()` already knows how to bring the app up, and React swaps this
      // screen for the shell as soon as the vault path lands in the store.
      // Reloading the renderer instead threw away the whole process — fonts,
      // bundle, and all — for the sake of re-running the same function.
      await boot()
    } catch (err) {
      if (problem?.vaultPath === path) setProblem({ vaultPath: path, message: describeError(err) })
      else toast(describeError(err), 'error')
      setBusy(false)
    }
  }

  const browse = async (): Promise<void> => {
    const picked = await window.stone.vault.choose()
    if (picked) await open(picked)
  }

  const separator = window.stone.platform === 'win32' ? '\\' : '/'
  // The vault this window failed to open is already offered above, with why.
  const recent = vaultLabels(recentVaults.filter((path) => path !== problem?.vaultPath))

  return (
    <div className="welcome">
      {/* Without this the first screen the user ever sees is an immovable
          window, with the traffic lights floating over the card. */}
      <div className="dragstrip" />

      <div className="welcome__card">
        <div className="welcome__mark">
          <StoneMark size={30} />
          <span className="eyebrow">Notes · Tasks · Canvas</span>
        </div>

        <h1 className="welcome__title">Stone</h1>
        <p className="welcome__lede">
          Everything you write is a markdown file you own. Pick where those files live and Stone
          builds the rest around them.
        </p>

        {problem && (
          <div className="welcome__problem" role="alert">
            <p>{problem.message}</p>
            <div className="welcome__problem-actions">
              <button type="button" className="btn btn--sm btn--primary" disabled={busy} onClick={() => void open(problem.vaultPath)}>
                Try again
              </button>
              <button type="button" className="btn btn--sm" disabled={busy} onClick={() => void browse()}>
                Choose another vault
              </button>
            </div>
          </div>
        )}

        {/*
         * A new window opens here too, so the vaults opened before come first, as
         * VS Code's Welcome lists recent folders (decision 125). The sync folders
         * below are for making a new one.
         */}
        {recent.length > 0 && (
          <div className="welcome__targets welcome__recent">
            <span className="eyebrow">Open a recent vault</span>
            {recent.map((vault) => (
              <button key={vault.path} type="button" className="target" disabled={busy} onClick={() => void open(vault.path)}>
                <span className="target__icon">{busy ? <IconSpinner /> : <IconFolder />}</span>
                <span className="target__body">
                  <b>{vault.name}</b>
                  <span>{vault.where}</span>
                </span>
              </button>
            ))}
          </div>
        )}

        <div className="welcome__targets">
          {recent.length > 0 && <span className="eyebrow">Or make a new one</span>}
          {targets.map((target) => (
            <button
              key={target.path}
              type="button"
              className="target"
              disabled={busy}
              onClick={() => void open(`${target.path}${separator}Stone`, true)}
            >
              <span className="target__icon">
                {busy ? <IconSpinner /> : target.kind === 'local' ? <IconFolder /> : <IconCloud />}
              </span>
              <span className="target__body">
                <b>{ICON_FOR[target.kind] ?? target.label}</b>
                <span>
                  {target.path}
                  {separator}Stone
                </span>
              </span>
            </button>
          ))}

          <button type="button" className="target" disabled={busy} onClick={() => void browse()}>
            <span className="target__icon">
              <IconFolder />
            </span>
            <span className="target__body">
              <b>Choose another folder</b>
              <span>Point Stone at an existing vault, including an Obsidian one</span>
            </span>
          </button>
        </div>

        <p className="welcome__note">
          Files stay plain markdown on disk. Putting the vault inside iCloud Drive or Google Drive is
          what syncs it between machines — Stone writes atomically and keeps a conflict copy if two
          devices edit the same note, so nothing is ever overwritten silently.
        </p>
      </div>
    </div>
  )
}
