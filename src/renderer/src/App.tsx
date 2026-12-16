import { useEffect, useMemo } from 'react'
import { useStone } from './store'
import { COMMANDS, buildKeymap } from './commands'
import { ChordNote, followKeys, heldByDialog } from './key-dispatch'
import { followMenuKey } from './menu-key'
import { TitleBar } from './components/TitleBar'
import { Sidebar } from './components/Sidebar'
import { Panes } from './components/Panes'
import { SearchView } from './components/SearchView'
import { TrashView } from './components/TrashView'
import { DatabaseView } from './components/DatabaseView'
import { CanvasView } from './components/CanvasView'
import { LibraryView } from './components/LibraryView'
import { SidePanels } from './components/SidePanels'
import { CommandPalette } from './components/CommandPalette'
import { StatusBar } from './components/StatusBar'
import { RecentVaults } from './components/RecentVaults'
import { InlineEdit } from './components/InlineEdit'
import { useZen } from './zen'
import { followVaultSettings } from './settings-sync'
import { followMenu } from './menu-sync'
import { followLanguageServers } from './lsp-state'
import { followProblems } from './problems-state'
import { followGit } from './git-state'
import { followToasts } from './notification-state'
import { followBoardsOpenedFrom } from './open-board'
import { followClosedDocs } from './closed-docs'
import { followWindowWidth } from './window-width'
import { followTerminals } from './terminal-state'
import { TerminalPanel } from './components/TerminalPanel'
import { ThemePicker } from './components/ThemePicker'
import { NotificationList } from './components/NotificationsBell'
import { DebugBar } from './components/DebugBar'
import { QuickOpen } from './components/QuickOpen'
import { SettingsModal } from './components/SettingsModal'
import { TabSwitcher } from './components/TabSwitcher'
import { PromptDialog } from './components/PromptDialog'
import { ClaudeDialog } from './components/ClaudeDialog'
import { Welcome } from './components/Welcome'
import { Toasts } from './components/Toasts'
import { ColumnResizer, applyColumnWidths, useColumnResizer } from './components/ColumnResizer'
import { keepWorkspaceSaved, restoreWorkspace } from './workspace-save'

function platformClass(): string {
  if (window.stone.platform === 'darwin') return 'is-mac'
  if (window.stone.platform === 'win32') return 'is-win'
  return 'is-linux'
}

export function App() {
  const ready = useStone((s) => s.ready)
  const settings = useStone((s) => s.settings)
  const vaultPath = useStone((s) => s.vaultPath)
  const view = useStone((s) => s.view)
  const switchingVault = useStone((s) => s.switchingVault)
  const zen = useZen((s) => s.on)
  const sidebarOpen = useStone((s) => s.sidebarOpen)

  useEffect(() => (vaultPath ? followVaultSettings() : undefined), [vaultPath])
  useEffect(() => followLanguageServers(), [])
  useEffect(() => followProblems(), [])
  useEffect(() => followGit(), [])
  useEffect(() => followToasts(), [])
  useEffect(() => followBoardsOpenedFrom(), [])
  useEffect(() => followClosedDocs(), [])
  useEffect(() => followWindowWidth(), [])
  useEffect(() => followTerminals(), [])
  const boot = useStone((s) => s.boot)

  const sidebarResize = useColumnResizer('sidebar', 'Sidebar width')
  const inspectorResize = useColumnResizer('inspector', 'Inspector width')

  // Restore the dragged widths once settings have loaded.
  useEffect(() => {
    if (!settings) return
    applyColumnWidths(settings)
  }, [settings?.sidebarWidth, settings?.inspectorWidth, settings])

  // Rebuilt only when the user rebinds something. Settings read again from disk arrive as a new object even when
  // no binding changed, and a new map would drop a first key still waiting for its second (decision 143).
  const bindingsText = JSON.stringify(settings?.keybindings ?? {})
  const keymap = useMemo(() => buildKeymap(JSON.parse(bindingsText) as Record<string, string[]>), [bindingsText])

  useEffect(() => {
    void boot()
      .then(restoreWorkspace)
      .then(keepWorkspaceSaved)
  }, [boot])

  useEffect(() => {
    document.documentElement.classList.add(platformClass())
  }, [])

  // Saves are debounced 900ms, which is right while the app runs and wrong at
  // the moment it stops: a sentence typed and immediately quit on was lost.
  useEffect(() => {
    const flush = (): void => {
      void useStone.getState().flushSaves()
    }
    window.addEventListener('beforeunload', flush)
    // ⌘Q and the dock menu start in main and never fire `beforeunload`, so main
    // holds the quit until this answers.
    const offFlush = window.stone.app.onFlush(() => useStone.getState().flushSaves())
    // A hidden window on macOS is the normal state of a running app, and the
    // most common way a session ends without `beforeunload` ever firing.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flush()
    })
    return () => {
      window.removeEventListener('beforeunload', flush)
      offFlush()
    }
  }, [])

  useEffect(() => followMenu(), [])

  useEffect(() => {
    // A menu item runs the same command body the keystroke does, and waits as it does while a dialog is open.
    return window.stone.menu.onInvoke((id) => {
      const command = COMMANDS.find((c) => c.id === id)
      if (command && !heldByDialog(command)) command.run({ query: '' })
    })
  }, [])

  useEffect(() => followKeys(keymap), [keymap])
  useEffect(() => followMenuKey(), [])

  useEffect(() => {
    // Mouse thumb buttons, which is how most people navigate back.
    const onMouse = (event: MouseEvent): void => {
      if (event.button === 3) {
        event.preventDefault()
        useStone.getState().goBack()
      }
      if (event.button === 4) {
        event.preventDefault()
        useStone.getState().goForward()
      }
    }

    window.addEventListener('mouseup', onMouse)
    return () => window.removeEventListener('mouseup', onMouse)
  }, [])

  if (!ready) {
    return (
      <div className="app">
        <div className="app__body">
          <div className="dragstrip" />
          <div className="empty">
            <div className="empty__inner">
              <p className="empty__title">Reading the vault…</p>
            </div>
          </div>
        </div>
      </div>
    )
  }

  // Settings are the app's as well as a vault's, so ⌘, and the menu open them before any vault is (decision 166).
  if (!vaultPath)
    return (
      <>
        <Welcome />
        <SettingsModal />
      </>
    )

  const showSidebar = view === 'notes' && !zen && sidebarOpen
  // Nothing takes input while the window switches vaults: typing then was saved into the new vault (decision 614).
  const switching = switchingVault !== null
  const showInspector = view === 'notes' && !zen

  return (
    <>
      {switching && (
        <p className="app__switching" role="status">
          Opening {switchingVault.slice(switchingVault.lastIndexOf('/') + 1)}…
        </p>
      )}
      <div className="app" data-zen={zen || undefined} inert={switching}>
        <div className="app__body">
          {!zen && <TitleBar />}

          <div className="app__panes">
            {showSidebar && (
              <>
                <Sidebar />
                <ColumnResizer side="right" {...sidebarResize} />
              </>
            )}

            <main className="pane">
              {/* Each editor pane is its own card; any other view is one card (decision 107). */}
              {view === 'search' || view === 'trash' || view === 'views' || view === 'canvas' || view === 'library' ? (
                // Focusable from code alone, so F6 has somewhere to land in a view with no control (decision 635).
                <div className="pane__card" tabIndex={-1}>
                  {view === 'search' ? (
                    <SearchView />
                  ) : view === 'trash' ? (
                    <TrashView />
                  ) : view === 'views' ? (
                    <DatabaseView />
                  ) : view === 'canvas' ? (
                    <CanvasView />
                  ) : (
                    <LibraryView />
                  )}
                </div>
              ) : (
                <Panes />
              )}
              <TerminalPanel />
            </main>

            {showInspector && (
              <>
                <ColumnResizer side="left" {...inspectorResize} />
                <SidePanels />
              </>
            )}
          </div>
          {!zen && <StatusBar />}
        </div>

        <CommandPalette />
        <ThemePicker />
        <NotificationList />
        <QuickOpen />
        <RecentVaults />
        <InlineEdit />
        <DebugBar />
        <SettingsModal />
        <TabSwitcher />
        <PromptDialog />
        <ClaudeDialog />

        <Toasts />
        <ChordNote />
      </div>
    </>
  )
}
