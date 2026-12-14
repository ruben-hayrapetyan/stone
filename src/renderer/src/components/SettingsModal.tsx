import { useEffect, useRef, useState } from 'react'
import { useStone } from '../store'
import { KeybindingSettings } from './KeybindingSettings'
import { CaptureSettings } from './CaptureSettings'
import { ExtensionSettings } from './ExtensionSettings'
import { ClaudeSettings } from './ClaudeSettings'
import { CodeSettings } from './CodeSettings'
import { FormatterSettings } from './FormatterSettings'
import { LanguageServerSettings } from './LanguageServerSettings'
import { DebuggerSettings } from './DebuggerSettings'
import { SnippetSettings } from './SnippetSettings'
import { PdfSettings } from './PdfSettings'
import { SettingsNav } from './SettingsNav'
import { IconPlus, IconTrash, IconX } from '../ui/icons'
import { useFocusTrap } from '../lib/focus-trap'
import { SettingField } from './SettingField'
import { BUILT_IN_THEMES } from '@shared/themes'
import { folderSetting } from '@shared/file-names'
import { endPreview, previewLook } from '../theme-preview'
import { COMMANDS, keysFor } from '../commands'
import { formatChord } from '../lib/keys'
import { VaultSet } from './VaultSet'
import { composing } from '../lib/composing'
import { importSummary } from '@shared/import-summary'


/** Below 11 the live-preview widgets stop lining up; above 28 nothing fits. */
const MIN_FONT = 11
const MAX_FONT = 28

function Toggle({
  checked,
  onChange,
  label
}: {
  checked: boolean
  onChange: (next: boolean) => void
  label: string
}) {
  return (
    <button
      type="button"
      className="switch"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
    />
  )
}

const IMPORT_TASK = 'import'

export function SettingsModal() {
  const open = useStone((s) => s.settingsOpen)
  const setOpen = useStone((s) => s.setSettingsOpen)
  const settings = useStone((s) => s.settings)
  const [canvasChord] = keysFor(COMMANDS.find((command) => command.id === 'view-canvas')!, settings?.keybindings ?? {})
  const canvasKey = canvasChord ? formatChord(canvasChord) : ''
  const vaultPath = useStone((s) => s.vaultPath)
  const updateSettings = useStone((s) => s.updateSettings)
  const openFolderHere = useStone((s) => s.openFolderHere)
  const openFolderInNewWindow = useStone((s) => s.openFolderInNewWindow)
  const addLibraryFolder = useStone((s) => s.addLibraryFolder)
  const removeLibraryFolder = useStone((s) => s.removeLibraryFolder)
  const refreshVault = useStone((s) => s.refreshVault)
  const toast = useStone((s) => s.toast)
  const importing = useStone((s) => s.running.some((task) => task.id === IMPORT_TASK))
  const dialog = useRef<HTMLDivElement>(null)
  const pane = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')

  // Each opening starts from the whole list, not from the last search.
  useEffect(() => {
    if (open) setQuery('')
  }, [open])

  useFocusTrap(dialog, open)

  // However Settings closes, a theme shown under the pointer is put back (decision 161); the buttons end a
  // preview only when the pointer or the focus leaves them, and Escape closes with the pointer still on one.
  useEffect(() => {
    if (open) return () => endPreview(null)
  }, [open])

  // On the window, so it works with focus anywhere, and in the bubble phase, so
  // a field that uses Escape itself (a suggestion list, a shortcut being
  // recorded) stops it first and Settings stays open.
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.defaultPrevented || composing(event)) return
      event.preventDefault()
      setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, setOpen])

  if (!open || !settings) return null

  return (
    <div className="overlay overlay--center" onMouseDown={() => setOpen(false)} role="presentation">
      <div
        className="modal modal--settings"
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <header className="modal__head">
          <h2 className="modal__title">Settings</h2>
          <button
            type="button"
            className="btn btn--ghost btn--icon btn--sm"
            style={{ marginLeft: 'auto' }}
            aria-label="Close settings"
            onClick={() => setOpen(false)}
          >
            <IconX size={14} />
          </button>
        </header>

        <div className="settings">
        <SettingsNav pane={pane} query={query} onQuery={setQuery} />
        <div className="modal__body settings__pane" ref={pane}>
          {/* ---------------------------------------------------------- vault */}
          <section>
            <div className="eyebrow" style={{ marginBottom: 'var(--sp-3)' }}>
              Vault
            </div>
            <div className="row">
              <div className="row__label">
                <b>Folder</b>
                <span className="mono truncate">{vaultPath ?? 'No vault chosen'}</span>
              </div>
              <div className="settings__actions">
                <button type="button" className="btn btn--sm" onClick={() => void openFolderInNewWindow()}>
                  Open in new window…
                </button>
                <button type="button" className="btn btn--sm" onClick={() => void openFolderHere()}>
                  Change
                </button>
              </div>
            </div>
            <div className="row" style={{ marginTop: 'var(--sp-3)' }}>
              <div className="row__label">
                <b>New notes folder</b>
                <span>Where notes land when created from the palette.</span>
                <VaultSet setting="inboxFolder" />
              </div>
              <SettingField
                className="field"
                style={{ width: 160 }}
                aria-label="New notes folder"
                value={settings.inboxFolder}
                onSave={(text) => void updateSettings({ inboxFolder: folderSetting(text) })}
              />
            </div>
          </section>

          <div className="divider" />

          {/* ----------------------------------------------------- appearance */}
          <section>
            <div className="eyebrow" style={{ marginBottom: 'var(--sp-3)' }}>
              Appearance
            </div>
            <div className="row" data-also="color colour">
              <div className="row__label">
                <b>Theme</b>
                <span>Rest the pointer or the keyboard on one to see it.</span>
              </div>
              {/* System first, because that is what a Mac app is expected to do and what the default is. */}
              <div
                className="segmented settings-themes"
                onMouseLeave={() => endPreview(null)}
                onBlur={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node | null)) endPreview(null)
                }}
              >
                {BUILT_IN_THEMES.map(({ id, label }) => (
                  <button
                    key={id}
                    type="button"
                    className="segmented__btn"
                    aria-selected={settings.theme === id}
                    onMouseEnter={() => previewLook({ theme: id, activeTheme: settings.activeTheme ?? null })}
                    onFocus={() => previewLook({ theme: id, activeTheme: settings.activeTheme ?? null })}
                    onClick={() => endPreview({ theme: id, activeTheme: settings.activeTheme ?? null })}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="row" style={{ marginTop: 'var(--sp-3)' }} data-also="font zoom">
              <div className="row__label">
                <b>Editor text size</b>
                <span>The prose measure grows with it, so the line length stays right.</span>
              </div>
              <div className="stepper">
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  aria-label="Smaller"
                  disabled={settings.editorFontSize <= MIN_FONT}
                  onClick={() =>
                    void updateSettings({
                      editorFontSize: Math.max(MIN_FONT, settings.editorFontSize - 1)
                    })
                  }
                >
                  −
                </button>
                <span className="stepper__value mono">{settings.editorFontSize}px</span>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  aria-label="Larger"
                  disabled={settings.editorFontSize >= MAX_FONT}
                  onClick={() =>
                    void updateSettings({
                      editorFontSize: Math.min(MAX_FONT, settings.editorFontSize + 1)
                    })
                  }
                >
                  +
                </button>
              </div>
            </div>

            <div className="row" style={{ marginTop: 'var(--sp-3)' }} data-also="font family">
              <div className="row__label">
                <b>Editor typeface</b>
                <span>Serif reads best for long prose; mono for code-heavy notes.</span>
              </div>
              <div className="segmented">
                {(['serif', 'sans', 'mono'] as const).map((font) => (
                  <button
                    key={font}
                    type="button"
                    className="segmented__btn"
                    aria-selected={settings.editorFont === font}
                    onClick={() => void updateSettings({ editorFont: font })}
                  >
                    {font[0].toUpperCase() + font.slice(1)}
                  </button>
                ))}
              </div>
            </div>

            <div className="row" style={{ marginTop: 'var(--sp-3)' }}>
              <div className="row__label">
                <b>Line width</b>
                <span>{settings.editorWidth}px of measure.</span>
              </div>
              <input
                type="range"
                min={560}
                max={1000}
                step={20}
                value={settings.editorWidth}
                aria-label="Editor line width"
                onChange={(e) => void updateSettings({ editorWidth: Number(e.target.value) })}
              />
            </div>

            <div className="row" style={{ marginTop: 'var(--sp-3)' }}>
              <div className="row__label">
                <b>Show Canvas in the view bar</b>
                <span>
                  {/* Read from the keymap, as the sentence named ⌘7 long after Canvas moved to ⌘3. */}
                  Off by default. {canvasKey ? `The palette and ${canvasKey} still open it` : 'The palette still opens it'} either way.
                </span>
              </div>
              <Toggle
                label="Show Canvas"
                checked={settings.showCanvas}
                onChange={(next) => void updateSettings({ showCanvas: next })}
              />
            </div>

            <div className="row" style={{ marginTop: 'var(--sp-3)' }}>
              <div className="row__label">
                <b>Week starts on Monday</b>
                <span>Affects the month grid and week view.</span>
              </div>
              <Toggle
                label="Week starts on Monday"
                checked={settings.weekStartsOn === 1}
                onChange={(next) => void updateSettings({ weekStartsOn: next ? 1 : 0 })}
              />
            </div>

            <div className="row" style={{ marginTop: 'var(--sp-3)' }}>
              <div className="row__label">
                <b>CSS snippets</b>
                <span>
                  Stylesheets inside the vault, applied on top of the theme. They sync with the
                  folder, so a look travels with the notes.
                </span>
              </div>
              <button
                type="button"
                className="btn btn--sm"
                onClick={() => {
                  void window.stone.vault
                    .pickCssSnippet()
                    .then((relPath) => {
                      if (!relPath) return
                      const next = [...new Set([...settings.cssSnippets, relPath])]
                      void updateSettings({ cssSnippets: next })
                    })
                    .catch((err: Error) => toast(err.message, 'error'))
                }}
              >
                Add a snippet
              </button>
            </div>
            {settings.cssSnippets.length > 0 && (
              <div className="chips">
                {settings.cssSnippets.map((snippet) => (
                  <button
                    key={snippet}
                    type="button"
                    className="tagchip"
                    data-tip="Remove this snippet"
                    onClick={() =>
                      void updateSettings({
                        cssSnippets: settings.cssSnippets.filter((s) => s !== snippet)
                      })
                    }
                  >
                    {snippet}
                    <b>remove</b>
                  </button>
                ))}
              </div>
            )}
          </section>

          <div className="divider" />

          <KeybindingSettings />

          <div className="divider" />

          <CaptureSettings />

          <div className="divider" />

          <ExtensionSettings />

          <div className="divider" />

          <ClaudeSettings />

          <div className="divider" />

          <CodeSettings>
            <FormatterSettings />
            <LanguageServerSettings />
            <DebuggerSettings />
          </CodeSettings>

          <div className="divider" />

          <SnippetSettings />

          <div className="divider" />

          <PdfSettings />

          <div className="divider" />

          {/* --------------------------------------------------------- editor */}
          <section>
            <div className="eyebrow" style={{ marginBottom: 'var(--sp-3)' }}>
              Editing
            </div>

            <div className="row">
              <div className="row__label">
                <b>Vim keybindings</b>
                <span>Modal editing, with a status line under the page.</span>
              </div>
              <Toggle
                label="Vim keybindings"
                checked={settings.vimMode}
                onChange={(next) => void updateSettings({ vimMode: next })}
              />
            </div>

            <div className="row" style={{ marginTop: 'var(--sp-3)' }}>
              <div className="row__label">
                <b>Wrap long lines</b>
                <span>Off, a long line runs on and the note scrolls sideways. Alt+Z switches it.</span>
              </div>
              <Toggle
                label="Wrap long lines"
                checked={settings.wordWrap}
                onChange={(next) => void updateSettings({ wordWrap: next })}
              />
            </div>

            <div className="row" style={{ marginTop: 'var(--sp-3)' }}>
              <div className="row__label">
                <b>Check spelling</b>
                <span>Uses the operating system dictionaries.</span>
              </div>
              <Toggle
                label="Check spelling"
                checked={settings.spellcheck}
                onChange={(next) => void updateSettings({ spellcheck: next })}
              />
            </div>

            <div className="row" style={{ marginTop: 'var(--sp-3)' }} data-also="local history backups">
              <div className="row__label">
                <b>Keep earlier versions</b>
                <span>
                  A copy of each note is kept under <code>.stone/snapshots</code> when it changes,
                  so a bad edit is recoverable after autosave has run.
                </span>
              </div>
              <Toggle
                label="Keep earlier versions"
                checked={settings.snapshotsEnabled}
                onChange={(next) => void updateSettings({ snapshotsEnabled: next })}
              />
            </div>

            <div className="row" style={{ marginTop: 'var(--sp-3)' }}>
              <div className="row__label">
                <b>Remind me</b>
                <span>
                  A notification when a task with a time falls due, or an event is about to start.
                </span>
              </div>
              <Toggle
                label="Reminders"
                checked={settings.remindersEnabled}
                onChange={(next) => void updateSettings({ remindersEnabled: next })}
              />
            </div>

            {settings.remindersEnabled && (
              <div className="row" style={{ marginTop: 'var(--sp-3)' }}>
                <div className="row__label">
                  <b>How much warning</b>
                  <span>{settings.reminderLeadMinutes} minutes beforehand.</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={60}
                  step={5}
                  value={settings.reminderLeadMinutes}
                  aria-label="Reminder lead time"
                  onChange={(e) =>
                    void updateSettings({ reminderLeadMinutes: Number(e.target.value) })
                  }
                />
              </div>
            )}
          </section>

          <div className="divider" />

          {/* ------------------------------------------------------- transfer */}
          <section>
            <div className="eyebrow" style={{ marginBottom: 'var(--sp-3)' }}>
              Import and export
            </div>

            <div className="row">
              <div className="row__label">
                <b>Import notes</b>
                <span>
                  Notion and Apple Notes export folders, Evernote <code>.enex</code> files, or any
                  folder of markdown. Notion&rsquo;s hashed filenames and property blocks are
                  converted as they come in.
                </span>
              </div>
              <div className="chips">
                {(
                  [
                    ['notion', 'Notion'],
                    ['evernote', 'Evernote'],
                    ['appleNotes', 'Apple Notes'],
                    ['markdown', 'Markdown']
                  ] as const
                ).map(([kind, label]) => (
                  <button
                    key={kind}
                    type="button"
                    className="btn btn--sm"
                    disabled={importing}
                    onClick={() => {
                      // One import at a time, shown while it runs: a second click ran a second import alongside,
                      // every note written twice, and nothing said the first was running (third audit, import 21).
                      const store = useStone.getState()
                      if (store.running.some((task) => task.id === IMPORT_TASK)) return
                      void store
                        .withTask(IMPORT_TASK, `Importing ${label} notes…`, () =>
                          window.stone.importer.run(kind, `Imported/${label}`)
                        )
                        .then((result) => {
                          if (!result) return
                          void refreshVault()
                          const summary = importSummary(result)
                          toast(summary.message, summary.kind)
                        })
                        .catch((err: Error) => toast(err.message, 'error'))
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="row" style={{ marginTop: 'var(--sp-3)' }}>
              <div className="row__label">
                <b>Export the vault</b>
                <span>A plain copy of every note, with the folder tree intact.</span>
              </div>
              <button
                type="button"
                className="btn btn--sm"
                onClick={() => {
                  void window.stone.exporter
                    .vault()
                    .then((result) => {
                      if (result) {
                        toast(`${result.count} notes exported to ${result.folder}.`, 'success')
                      }
                    })
                    .catch((err: Error) => toast(err.message, 'error'))
                }}
              >
                Choose a folder
              </button>
            </div>
          </section>

          <div className="divider" />

          {/* ------------------------------------------------------ documents */}
          <section>
            <div className="eyebrow" style={{ marginBottom: 'var(--sp-3)' }}>
              Documents
            </div>

            <div className="row">
              <div className="row__label">
                <b>Watched folders</b>
                <span>
                  Folders of PDFs Stone indexes. They appear under Docs in the sidebar, answer to{' '}
                  <code>[[wikilinks]]</code>, and their text turns up in search. Nothing is moved or
                  rewritten.
                </span>
              </div>
              <div style={{ display: 'flex', gap: 'var(--sp-2)' }}>
                <button
                  type="button"
                  className="btn"
                  onClick={() => void addLibraryFolder('index')}
                >
                  <IconPlus size={13} />
                  Watch a folder
                </button>
                <button
                  type="button"
                  className="btn"
                  data-tip="Copy anything new into the vault's attachments folder, so the vault stays self-contained"
                  onClick={() => void addLibraryFolder('copy')}
                >
                  Import a folder
                </button>
              </div>
            </div>

            {settings.libraryFolders.length === 0 ? (
              <p className="hint" style={{ marginTop: 'var(--sp-3)' }}>
                No folders yet.
              </p>
            ) : (
              <div style={{ marginTop: 'var(--sp-3)' }}>
                {settings.libraryFolders.map((folder) => (
                  <div key={folder.id} className="row" style={{ marginTop: 'var(--sp-2)' }}>
                    <div className="row__label">
                      <b>{folder.label}</b>
                      <span className="mono truncate">{folder.path}</span>
                    </div>
                    <span className="hint">{folder.mode === 'copy' ? 'copies in' : 'in place'}</span>
                    <button
                      type="button"
                      className="btn btn--ghost btn--icon btn--sm"
                      aria-label={`Stop watching ${folder.label}`}
                      data-tip="Stop watching this folder. The files themselves are left alone."
                      onClick={() => void removeLibraryFolder(folder.id)}
                    >
                      <IconTrash size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

        </div>
        </div>

        <footer className="modal__foot">
          <button type="button" className="btn btn--primary" onClick={() => setOpen(false)}>
            Done
          </button>
        </footer>
      </div>
    </div>
  )
}
