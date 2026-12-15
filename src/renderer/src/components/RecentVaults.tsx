import { useEffect, useMemo, useRef, useState } from 'react'
import { create } from 'zustand'
import { useStone } from '../store'
import { vaultLabels } from '@shared/recent-vaults'
import { fuzzyWords, highlight } from '../lib/fuzzy'
import { useFocusTrap } from '../lib/focus-trap'
import { useOnePicker } from '../lib/one-picker'
import { IconFolder, IconX } from '../ui/icons'
import { composing } from '../lib/composing'

/** VS Code's Open Recent: the vaults opened last, filtered as you type. */
export const useRecentVaults = create<{ open: boolean }>(() => ({ open: false }))

export function openRecentVaults(): void {
  useRecentVaults.setState({ open: true })
}

export function RecentVaults() {
  const open = useRecentVaults((s) => s.open)
  const recent = useStone((s) => s.settings?.recentVaults ?? [])
  const current = useStone((s) => s.vaultPath)
  const openVault = useStone((s) => s.openVault)
  const openFolderHere = useStone((s) => s.openFolderHere)
  const [query, setQuery] = useState('')
  const [cursor, setCursor] = useState(0)
  const dialog = useRef<HTMLDivElement>(null)
  useFocusTrap(dialog, open)

  const close = (): void => useRecentVaults.setState({ open: false })
  useOnePicker(open, close)

  useEffect(() => {
    if (!open) return
    setQuery('')
    setCursor(0)
  }, [open])

  const rows = useMemo(
    () =>
      vaultLabels(recent.filter((path) => path !== current)).flatMap((label) => {
        const hit = fuzzyWords(query, label.name) ?? (query ? null : { ranges: [] as [number, number][], score: 0 })
        return hit ? [{ ...label, ranges: hit.ranges }] : []
      }),
    [recent, current, query]
  )

  if (!open) return null

  const noOther = !recent.some((path) => path !== current)
  const choose = (path: string): void => {
    close()
    void openVault(path)
  }
  const openFolder = (): void => {
    close()
    void openFolderHere()
  }
  const forget = async (path: string): Promise<void> => {
    const recentVaults = await window.stone.settings.forgetRecentVault(path)
    const settings = useStone.getState().settings
    if (settings) useStone.setState({ settings: { ...settings, recentVaults } })
  }

  return (
    <div className="overlay overlay--top" onMouseDown={close} role="presentation">
      <div className="palette" ref={dialog} role="dialog" aria-modal="true" aria-label="Open a recent vault" onMouseDown={(e) => e.stopPropagation()}>
        <input
          // Focused by the focus trap, once it has noted where the keys were to give them back (decision 632).
          data-autofocus
          className="palette__input"
          placeholder="Open a recent vault…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setCursor(0)
          }}
          onKeyDown={(e) => {
            if (composing(e.nativeEvent)) return
            if (e.key === 'ArrowDown') setCursor((c) => Math.min(c + 1, rows.length - 1))
            else if (e.key === 'ArrowUp') setCursor((c) => Math.max(c - 1, 0))
            else if (e.key === 'Enter' && rows[cursor]) choose(rows[cursor].path)
            else if (e.key === 'Enter' && noOther) openFolder()
            else if (e.key === 'Escape') close()
            else return
            e.preventDefault()
          }}
        />
        <div className="palette__list">
          {rows.length === 0 && <p className="palette__empty">{noOther ? 'No other vault opened yet.' : 'No recent vault matches.'}</p>}
          {/* The list ended there when no other vault had been opened; a folder can be (decision 171). */}
          {noOther && (
            <div className="palette__row" data-active="true" role="button" onClick={openFolder}>
              <span className="palette__icon">
                <IconFolder size={15} />
              </span>
              <span className="palette__label">Open a folder…</span>
            </div>
          )}
          {rows.map((row, index) => (
            <div key={row.path} className="palette__row" data-active={index === cursor} onMouseMove={() => setCursor(index)} onClick={() => choose(row.path)} role="button">
              <span className="palette__icon">
                <IconFolder size={15} />
              </span>
              <span className="palette__label truncate">
                {highlight(row.name, row.ranges).map((chunk, i) => (chunk.hit ? <b key={i} className="palette__hit">{chunk.text}</b> : <span key={i}>{chunk.text}</span>))}
                <span className="palette__sub palette__sub--beside">{row.where}</span>
              </span>
              <button
                type="button"
                className="btn btn--ghost btn--sm btn--icon"
                aria-label={`Remove ${row.name} from the list`}
                onClick={(e) => {
                  e.stopPropagation()
                  void forget(row.path)
                }}
              >
                <IconX size={12} />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
