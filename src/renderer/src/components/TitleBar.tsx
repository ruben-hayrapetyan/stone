import { useEffect, useState } from 'react'
import { isDarkTheme, nextTheme, themeLabel } from '@shared/themes'
import type { Settings } from '@shared/types'
import { useStone, type View } from '../store'
import { COMMANDS_BY_ID } from '../commands'
import { keysShown } from '../shown-keys'
import { formatChord } from '../lib/keys'
import { exportNoteToPdf } from '../export-note'
import { Tip } from '../ui/Tip'
import { windowTitle } from '@shared/window-title'
import { tabLabel } from './Panes'
import {
  IconBoard,
  IconNote,
  IconSearch,
  IconSettings,
  IconSun,
  IconMoon,
  IconContrast,
  IconSpinner,
  IconPrint,
  StoneMark
} from '../ui/icons'

const VIEWS: {
  id: View
  label: string
  icon: typeof IconNote
  /** The command whose binding this button reflects, so hints stay honest. */
  command: string
  /** Shown only when switched on — off by default, to keep the bar honest. */
  optional?: boolean
}[] = [
  { id: 'notes', label: 'Notes', icon: IconNote, command: 'view-notes' },
  // Documents are not here on purpose: they open in the ordinary panes, are
  // listed in the sidebar, and answer to `[[links]]` — a screen of their own
  // would put them back in a box the rest of the app has to reach into.
  { id: 'canvas', label: 'Canvas', icon: IconBoard, command: 'view-canvas', optional: true }
]

/**
 * The chord actually bound to a command, formatted for display.
 *
 * The bar used to hardcode ⌘1 … ⌘7 while `buildKeymap` resolved the same
 * commands through the user's overrides, so rebinding a view left the tooltip
 * advertising a shortcut that no longer worked.
 */
function hintFor(id: string, overrides: Settings['keybindings']): string | undefined {
  const command = COMMANDS_BY_ID.get(id)
  if (!command) return undefined
  const [chord] = keysShown(command, overrides)
  return chord ? formatChord(chord) : undefined
}

function vaultName(path: string | null): string {
  if (!path) return 'Stone'
  const parts = path.split(/[\\/]/).filter(Boolean)
  return parts[parts.length - 1] ?? 'Stone'
}

export function TitleBar() {
  const view = useStone((s) => s.view)
  const setView = useStone((s) => s.setView)
  const settings = useStone((s) => s.settings)
  const vaultPath = useStone((s) => s.vaultPath)
  const updateSettings = useStone((s) => s.updateSettings)
  const setPalette = useStone((s) => s.setPalette)
  const setSettingsOpen = useStone((s) => s.setSettingsOpen)
  const activeRelPath = useStone((s) => s.activeRelPath)
  const [exporting, setExporting] = useState(false)

  const bindings = settings?.keybindings ?? {}

  // System → Limestone → Basalt → Tango. A two-way toggle silently destroyed `system`,
  // which after the first click could only be recovered from Settings.
  const theme = settings?.theme ?? 'system'
  const following = nextTheme(theme)
  const currentLabel = theme === 'system' ? 'Matching the system' : themeLabel(theme)
  const themeIcon = theme === 'system' ? <IconContrast /> : isDarkTheme(theme) ? <IconMoon /> : <IconSun />
  const canExport = view === 'notes' && Boolean(activeRelPath)

  // The window says which note and vault it shows, so two windows read apart (decision 667).
  useEffect(() => {
    const note = view === 'notes' && activeRelPath ? tabLabel(activeRelPath) : null
    document.title = windowTitle(note, vaultPath ? vaultName(vaultPath) : null)
  }, [view, activeRelPath, vaultPath])

  return (
    <header className="titlebar">
      <div className="titlebar__mark">
        <StoneMark />
        <span className="titlebar__vault truncate">{vaultName(vaultPath)}</span>
      </div>

      {/*
        Not a tablist. That role commits to arrow-key movement within one tab
        stop, `aria-controls`, and a matching tabpanel — none of which this has,
        and none of which it wants. Switching the whole screen is navigation.
      */}
      <nav className="segmented" aria-label="Views">
        {VIEWS.filter((v) => !v.optional || settings?.showCanvas || view === v.id).map(
          ({ id, label, icon: Icon, command }) => (
            <Tip key={id} label={label} keys={hintFor(command, bindings)}>
              <button
                type="button"
                aria-current={view === id ? 'page' : undefined}
                className="segmented__btn"
                data-active={view === id}
                onClick={() => setView(id)}
              >
                <Icon size={14} />
                {label}
              </button>
            </Tip>
          )
        )}
      </nav>

      <div className="titlebar__spacer" />

      <button type="button" className="omni" onClick={() => setPalette(true)}>
        <IconSearch size={14} />
        Search or jump to…
        <span className="omni__hint">{formatChord(hintFor('palette', bindings) ?? 'Mod+K')}</span>
      </button>

      {/*
        The slot is permanent and the button inside it is disabled off a note.
        It used to unmount instead, which was honest about the action being
        unavailable but slid the two buttons to its right sideways every time
        the user changed view — a control that jumps is worse than either.
      */}
      <Tip
        label={canExport ? 'Export this note as a PDF' : 'Open a note to export it'}
        keys={hintFor('export-pdf', bindings)}
      >
        <button
          type="button"
          className="btn btn--ghost btn--icon"
          aria-label="Export this note as a PDF"
          disabled={!canExport || exporting}
          onClick={() => {
            if (!activeRelPath) return
            setExporting(true)
            void exportNoteToPdf(activeRelPath).finally(() => setExporting(false))
          }}
        >
          {exporting ? <IconSpinner /> : <IconPrint />}
        </button>
      </Tip>

      <Tip label={`Theme: ${currentLabel}`}>
        <button
          type="button"
          className="btn btn--ghost btn--icon"
          aria-label={`Theme: ${currentLabel}. Switch to ${following === 'system' ? 'matching the system' : themeLabel(following)}`}
          onClick={() => void updateSettings({ theme: following })}
        >
          {themeIcon}
        </button>
      </Tip>

      <Tip label="Settings" keys={hintFor('settings', bindings)}>
        <button
          type="button"
          className="btn btn--ghost btn--icon"
          aria-label="Settings"
          onClick={() => setSettingsOpen(true)}
        >
          <IconSettings />
        </button>
      </Tip>
    </header>
  )
}
