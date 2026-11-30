# Stone usability audit: the app around the editor (vs VS Code)

Area: first run and vaults, settings, keybindings, themes, side panels, toasts and errors, trash, version history, window sizes, keyboard and focus.

Setup used in every repro below:

```
cd /Users/rubenhayrapetyan/Downloads/Code/stone
export STONE_CTL_DIR=<audit>/app-session
A=<audit>
C="node scripts/stone-ctl.mjs"
$C launch --restart --fresh --no-build --vault $A/app-vault
```

The fixture vault `$A/app-vault` holds Welcome.md (wikilinks and headings), Ideas.md (valid frontmatter), Broken.md (invalid YAML frontmatter), Journal/2026-11-29.md and Projects/Alpha/Plan.md. `$A/app-vault2` holds Other.md.

Shots are in `$A/shots/app-*.png`.

Counts: 5 high, 16 medium, 6 low.

---

## Findings (most important first)

### 1. Switching vaults with an unsaved edit writes that note into the new vault
- Severity: high
- Stone: I typed a line into Welcome.md and opened another folder (Mod+O or Settings > Vault > Change) before the 900 ms autosave fired. The line was never saved to `app-vault/Welcome.md`. Instead Stone created `app-vault2/Welcome.md` with the whole note plus the new line. So the edit is missing from the right vault and a stray copy of the note appears in the other one. No prompt and no toast.
- VS Code: before switching folders it saves dirty editors, or asks "Do you want to save the changes…?". It never writes a file into another workspace.
- Repro:
  ```
  $C click text=Welcome
  $C click css=.cm-content --at bottom
  $C type "Unsaved line XYZ"
  $C doc            # dirty: true
  $C dialogs --answer "[\"$A/app-vault2\"]"
  $C run open-folder
  grep -c XYZ $A/app-vault/Welcome.md     # 0
  cat $A/app-vault2/Welcome.md            # whole note + "Unsaved line XYZ"
  ```
- Source: `src/renderer/src/store.ts:1661-1666`. `openFolderHere` awaits `vault.open(picked)` (main switches vault) and then calls `window.location.reload()`. The `beforeunload` flush (`App.tsx:74-77`, `flushSaves` at `store.ts:1262`) runs after the switch, so it saves the old relPath into the new vault. The fix is to `await flushSaves()` before `vault.open`.

### 2. One typo in settings.json silently resets every setting, and the next change erases the file
- Severity: high
- Stone: I hand-edited settings.json, leaving a stray comma, a custom keybinding (`view-trash: Mod+Shift+T`), font size 20 and a favourite. On launch the app silently came up with defaults (font 16), with no toast. Then I clicked "Larger" in Settings. Stone rewrote the file from defaults, so the keybinding, the favourite and every other customisation were gone.
- VS Code: it reports the JSON error in settings.json, keeps every setting it can parse, and never rewrites the user's file wholesale.
- Repro:
  ```
  $C quit
  # put a ",," after "vimMode": false in $A/app-session/user-data/settings.json, plus a custom keybinding and favourite
  $C launch --no-build --vault $A/app-vault
  $C state settings | grep editorFontSize    # 16: defaults, no warning
  $C press Mod+, ; $C click label=Larger
  grep -c view-trash $A/app-session/user-data/settings.json   # 0: wiped
  ```
  (A copy of the corrupt file is at `$A/settings-corrupt.json`.)
- Source: `src/main/settings.ts:61-71` (a `catch` falls back to `DEFAULT_SETTINGS` silently) and `settings.ts:84-95` (`saveSettings` writes the whole merged object over the file).

### 3. Typing into an input with autocomplete suggestions crashes the window, with no recovery
- Severity: high
- Stone: typing one character into Properties > "Add a property" (when a known key matches), or into Settings > Claude > Model, crashed the app every time, and stone-ctl then reported "Stone is not running". The first time, the Electron main process stayed alive with no renderer, so the window was dead. On a re-check, after the lead reverted their stone-ctl change, the whole app exited. It happened headless and with `--visible`, on a note with broken frontmatter and on a plain note (Plan.md). On Ideas.md, whose keys were already used, typing did not crash.
- VS Code: suggestion widgets don't crash it. If a renderer does die, VS Code shows "The window has crashed — Reopen / Close".
- Repro:
  ```
  $C run go-to-file ; $C type Plan ; $C press Enter
  $C click label=Properties
  $C click "text=Add a property"
  $C press s            # stone-ctl: SyntaxError: Unexpected end of JSON input; then "Stone is not running"
  # also:  $C press Mod+, ; $C click label="Claude model" ; $C press Mod+A ; $C press o
  ```
- Source: both inputs use a native `<datalist>`: `src/renderer/src/components/SidePanels.tsx:433,447` (`list="prop-known-keys"`) and `ClaudeSettings.tsx:90`. Electron 34's datalist popup seems to take the renderer down. `src/main/index.ts:224-226` only logs `render-process-gone` and never reloads the window or tells the user. Caveat: input came from stone-ctl's synthetic key events, so please confirm once by hand. The fact that the app does not recover stands either way.

### 4. ⌘W closes the whole window even with note tabs open; no shortcut closes a tab
- Severity: high
- Stone: with two notes open in tabs, ⌘W closed the window. On macOS the app keeps running with no window. `close-tab` has no default key and is hidden from the palette, so the keyboard cannot close a tab.
- VS Code: ⌘W closes the active editor, and closes the window only when no editors are left. "View: Close Editor" is in the palette.
- Repro:
  ```
  $C click "css=.sidebar >> text=Ideas"
  $C press Mod+W       # "target closed while handling command"
  $C status            # No window is open
  $C commands close    # close-tab has no key
  ```
- Source: `src/renderer/src/commands.ts:316-338` (`close-tab`: `defaultKeys: []`, `paletteHidden: true`; `close-window`: `Mod+W`).

### 5. In the palette, Enter on a command's name creates a note with that name instead of running the command
- Severity: high
- Stone: ⌘K, type `settings`, Enter created `Notes/settings.md`. The rows for creating a note, asking Claude and animating always come first, and "Open settings" is listed after them. Commands only match on a plain substring of their label, so `keyboard`, `shortcut`, `version`, `close`, `links` and `>theme` find nothing useful. Only 6 command rows show, and 3 of them are those fixed rows.
- VS Code: the best fuzzy match is selected first. The palette searches command names and aliases ("Preferences: Open Keyboard Shortcuts" matches "keyboard" and "shortcut"), and `>` switches to command mode.
- Repro:
  ```
  $C press Mod+K ; $C type settings ; $C snapshot | grep -A6 '"Commands"'
  $C press Enter
  $C tree | grep settings      # Notes/settings.md
  $C press Mod+K ; $C type keyboard ; $C snapshot | grep -A6 '"Commands"'
  ```
- Source: `src/renderer/src/components/CommandPalette.tsx:89-93` (substring filter, `slice(0, 6)`) and `:119-125` (rows are not ranked). The fixed rows come from `commandLabel` with `query` in `commands.ts`.

### 6. Escape does not close Settings
- Severity: medium
- Stone: with Settings open and focus on its own Close button, Escape does nothing. You have to click ×, click Done, or click the backdrop. Clicking the backdrop also swallows that click, so my first click on the title-bar theme button only closed the modal.
- VS Code: Escape closes every modal and quick pick. Settings is an ordinary editor tab.
- Repro: `$C press Mod+, ; $C eval 'document.activeElement.getAttribute("aria-label")'` returns "Close settings". Then `$C press Escape ; $C snapshot | grep -c 'dialog "Settings"'` still returns 1.
- Source: `src/renderer/src/components/SettingsModal.tsx:62-75`. There is no keydown handler, and `useFocusTrap` (`lib/focus-trap.ts`) handles only Tab.

### 7. Keybinding editor: silent conflicts that take over core shortcuts, no two-step chords, no search by key
- Severity: medium
- Stone:
  - Recording accepts any chord with no confirmation. Adding ⌘K to "Open settings" or "Open the trash" took ⌘K away from the palette, because "the last one wins". The red warning says "Also bound to another command" but doesn't say which command, and offers nothing to resolve it.
  - The title bar and the empty state still advertise "⌘K".
  - Recording takes one chord. Pressing ⌘K ⌘T stored only ⌘K, so sequences like Mod+K Mod+S are impossible.
  - The filter matches labels only. Typing `⌘K` or `Mod+K` shows nothing, so you can't ask "what is ⌘K bound to?".
  - Clicking a chord removes it immediately, with no undo.
  - Editor-level keys (bold, lists and so on) are not listed.
  - "Use the dark theme" is listed under a label that changes with the current state.
- VS Code: the keybinding editor lets you search by key ("Record Keys"), lists conflicts with the other commands named, supports chords such as ⌘K ⌘S, and has keybindings.json.
- Repro:
  ```
  $C press Mod+,
  $C type settings --into "css=input[placeholder='Filter commands…']"
  $C click label="Add a shortcut for Open settings" ; $C press Mod+K
  $C snapshot | sed -n '/Shortcuts/,/Capture/p'
  $C click "css=.modal__head button" ; $C press Mod+K ; $C snapshot | grep dialog   # Settings, not the palette
  # Chord: on "Open the trash", press Mod+K then Mod+T. Only Mod+K is stored.
  ```
- Screenshot: `$A/shots/app-07-keybinding-conflict.png`, `$A/shots/app-09-chord.png`
- Source: `src/renderer/src/components/KeybindingSettings.tsx:50-62` (`record`: one chord, no conflict check), `:66-68` (label-only filter), `:105-109` (unnamed warning), `:117` (click removes).

### 8. Settings cannot be searched or edited as text, and hand edits are ignored and then overwritten
- Severity: medium
- Stone: Settings is one long modal of about 15 sections (Vault, Appearance, Keyboard, Capture, Themes and plugins, Claude, Code, PDF export, Editing, Import and export, Documents). It has no table of contents and no search; the "Filter commands…" box filters only shortcuts. There is no way to open settings.json. When I edited settings.json while Stone ran (font 22, vim on), the change was ignored, and the next UI change overwrote it.
- VS Code: search across all settings, a section tree, "Open Settings (JSON)", and live reload of the JSON.
- Repro:
  ```
  $C press Mod,      # scroll; only the Shortcuts filter exists
  sed -i '' 's/"editorFontSize": [0-9]*/"editorFontSize": 22/' $A/app-session/user-data/settings.json
  $C state settings | grep editorFontSize     # unchanged
  $C click text=Serif ; grep editorFontSize $A/app-session/user-data/settings.json   # back to the old value
  ```
- Screenshot: `$A/shots/app-05-settings.png`
- Source: `src/main/settings.ts:59-72`. A module-level `cache` is never invalidated and nothing watches the file.

### 9. All settings are global, so one vault's favourites show up in another vault
- Severity: medium
- Stone: I favourited Ideas.md in app-vault. In app-vault2, an unrelated Ideas.md showed under Favourites. Favourites, saved views, the new-notes folder, library folders, the CSS snippet list and the active theme are all stored once, in userData, as vault-relative paths.
- VS Code: User settings are separate from Workspace settings (`.vscode/settings.json`). Per-workspace state is kept per workspace.
- Repro:
  ```
  $C click "css=.sidebar >> text=Ideas" --right ; $C click "text=Add to favourites"
  echo "# Ideas in vault 2 (unrelated)" > $A/app-vault2/Ideas.md
  $C launch --restart --no-build --vault $A/app-vault2
  $C snapshot | grep -A2 Favourites
  ```
- Source: `src/main/settings.ts:6-53` (`favorites`, `savedViews`, `inboxFolder`, `cssSnippets`, `activeTheme` and `libraryFolders` live in the one global file).

### 10. No recent vaults anywhere, and "New window" shows the first-run screen
- Severity: medium
- Stone: no list of recent folders exists on the Welcome screen, in the File menu or in Settings. "New window" (⇧⌘N) opens the first-run Welcome card, which offers to create `…/Stone` folders in iCloud Drive, OneDrive or Documents, and does not list the two vaults I had just used. Getting back to a previous vault means browsing for it again.
- VS Code: File > Open Recent, recent folders on the Welcome page, and ⌃R.
- Repro: `$C menu` (File has no Open Recent). Then `$C run new-window ; $C snapshot` shows only the cloud targets and "Choose another folder". To get rid of that window: `$C press Mod+W`.
- Screenshot: `$A/shots/app-04-welcome-newwindow.png`
- Source: `src/renderer/src/components/Welcome.tsx` (only `cloudTargets()`), `src/main/menu.ts:128-141`. Nothing in `src` records recent vaults.

### 11. Open tabs and side panels are not restored after a restart
- Severity: medium
- Stone: with Plan.md and another note open in tabs and the Properties panel open, quitting and relaunching gave "Nothing open" with the panel closed.
- VS Code: it restores open editors, splits, view state and panels per workspace.
- Repro: `$C state activeRelPath` (Plan.md). Then `$C launch --restart --no-build --vault $A/app-vault ; $C state activeRelPath` gives null.
- Source: no tab or session persistence exists in `src/renderer/src/store.ts` (no localStorage, no session file).

### 12. Save conflicts: misleading message, no compare, and the copy looks like the original in the sidebar
- Severity: medium
- Stone: when another program rewrote Plan.md while I had unsaved typing, Stone kept its own text and saved the other version as `Plan (conflict 2026-11-30T22-15-13).md`. The error toast says "Another device had also changed this note" (it was another app on this Mac). It offers only Copy and Dismiss: no "Compare" and no "Open the other version". It also disappears after 10 s. For Welcome.md the conflict copy appeared in the sidebar as a second item also titled "Welcome", because the title comes from the H1, so the two can't be told apart.
- VS Code: "Failed to save: the content of the file is newer". The notification offers Compare (a diff editor) and Overwrite, and stays in the notification centre.
- Repro:
  ```
  $C run go-to-file ; $C type Plan ; $C press Enter
  $C click css=.cm-content --at bottom ; $C type " LOCAL" & sleep 0.3; printf '# Plan\n\nEXTERNAL REWRITE.\n' > $A/app-vault/Projects/Alpha/Plan.md; wait
  $C snapshot | grep -A3 alert
  ls $A/app-vault/Projects/Alpha/
  ```
- Screenshot: `$A/shots/app-17-conflict-toast.png` (with the two "Welcome" rows in the sidebar).
- Source: `src/renderer/src/store.ts:618-620`.

### 13. A note deleted on disk while open shows no sign of it, and typing silently recreates it
- Severity: medium
- Stone: after `rm Journal/2026-11-29.md`, the tab stayed open with a green "Saved" dot, no strike-through and no banner. Typing one character silently recreated the file. If another synced device deleted it, the note comes back without the user knowing.
- VS Code: the tab title gets a strike-through and "(deleted)". Saving it is an explicit act.
- Repro:
  ```
  $C run go-to-file ; $C type 2026-11-29 ; $C press Enter
  rm $A/app-vault/Journal/2026-11-29.md ; sleep 2
  $C snapshot | grep -i saved
  $C click css=.cm-content --at bottom ; $C type " more" ; ls $A/app-vault/Journal
  ```
- Screenshot: `$A/shots/app-18-deleted-on-disk.png`

### 14. Errors vanish after 10 s with no history, and new success toasts push older errors out
- Severity: medium
- Stone: every toast, errors included, closes after 10 s, and there is nowhere to see it again. The stack holds 4: after 3 errors and 2 success toasts, the first error ("Could not save Notes/x1.md…") had been pushed out by "Moved to the vault trash.". The toasts sit centre-bottom over the editor. In the screenshot the Copy and Dismiss controls are not visible until you hover. A code comment still says "errors deliberately never expire".
- VS Code: errors stay until dismissed. The notification centre (the bell) keeps all of them, and "Do not disturb" exists.
- Repro:
  ```
  for i in 1 2 3; do $C call toast "\"Could not save Notes/x$i.md: ENOSPC\"" '"error"'; done
  $C call toast '"Vault reindexed."' '"success"' ; $C call toast '"Moved to the vault trash."' '"success"'
  $C snapshot | sed -n '/Dismiss all/,$p'      # x1 is gone
  $C call toast '"Simulated failure"' '"error"' ; sleep 11 ; $C snapshot | grep alert   # gone
  ```
- Screenshot: `$A/shots/app-25-toast-stack.png`
- Source: `src/renderer/src/store.ts:366-367` (`MAX_TOASTS = 4`, `TOAST_MS = 10_000` for all tones), `:707-710` (`slice(-MAX_TOASTS)` drops the oldest regardless of tone), `:692-695` (the outdated comment).

### 15. Trash is hard to find and, once open, hard to leave
- Severity: medium
- Stone: the trash can be reached only through the palette ("Open the trash"). It is not in the sidebar, the View menu or the File menu. "Moved to the vault trash." has no Undo or "Show" action. The Trash view replaces the sidebar and editor with no back button, and Escape and ⌘[ do nothing; you must click "Notes" in the title bar. Clicking a trashed item does nothing (no preview), and the original folder is not shown. Good parts: Restore works ("Restored to Ideas.md.") and Empty trash asks inline ("This cannot be undone").
- VS Code: Delete moves to the OS trash, and ⌘Z in the Explorer undoes it. (Obsidian and Notion show the trash in the sidebar.)
- Repro:
  ```
  $C click "css=.sidebar >> text=Ideas" --right ; $C click "text=Move to trash"   # toast has no Undo
  $C menu | grep -i trash          # nothing
  $C run view-trash ; $C press Escape ; $C press "Mod+[" ; $C state view    # still "trash"
  $C click text=Ideas ; $C state view    # still "trash", no preview
  ```
- Screenshot: `$A/shots/app-14-trash-toast.png`, `$A/shots/app-15-trash.png`, `$A/shots/app-16-empty-confirm.png`
- Source: `src/renderer/src/App.tsx:192` (trash is a whole-pane view), `src/renderer/src/store.ts:1342` (toast with no action).

### 16. The layout breaks at small widths, and the minimum window is large
- Severity: medium
- Stone: the minimum window is 940×620, so Stone cannot take half of a 1440-px-wide screen. At 940×620, and even at 1100×700, with a split and a side panel open: "Vault root" wraps onto two lines, the note name overlaps "Saved" ("Wel..Saved"), and the page title is cut mid-word ("Welc", "Welcome"). The side panel keeps about 600 px while the editors are squeezed. Long titles never wrap, even at 2560 px wide ("Welcome (conflict 2026-11-30T22-").
- VS Code: the minimum is about 400×270. Breadcrumbs truncate cleanly, and side bars collapse or can be dragged narrower.
- Repro:
  ```
  $C click "css=.sidebar >> text=Welcome" ; $C click label=Outline ; $C press Mod+Shift+E
  $C resize 400x300 ; $C eval '[innerWidth, innerHeight]'   # [940, 620]
  $C shot $A/shots/app-21-min-size-split.png
  $C resize 1100x700 ; $C shot $A/shots/app-22-1100.png
  $C resize 2560x1440 ; $C shot $A/shots/app-23-large.png
  ```
- Screenshot: `$A/shots/app-20-min-size.png`, `$A/shots/app-21-min-size-split.png`, `$A/shots/app-22-1100.png`, `$A/shots/app-23-large.png`
- Source: `src/main/index.ts:163-164` (`minWidth: 940, minHeight: 620`).

### 17. Vault errors are swallowed or shown as "empty"
- Severity: medium
- Stone:
  - Opening an unreadable folder (chmod 000) as the vault showed "This folder is empty — Open the folder you actually want to work in", and `stone-ctl logs` gave only "error: Error".
  - When Open folder failed (the picked path was a file), no toast appeared at all. The only trace was an unhandled rejection in the logs: `EEXIST: file already exists, mkdir …/Welcome.md`.
- VS Code: it shows a modal or notification naming the path and the cause, for example "Unable to open folder: permission denied".
- Repro:
  ```
  mkdir -p $A/locked-vault; echo x > $A/locked-vault/x.md; chmod 000 $A/locked-vault
  $C launch --restart --no-build --vault $A/locked-vault ; $C snapshot | grep -i empty ; $C logs
  chmod 755 $A/locked-vault
  $C dialogs --answer "[\"$A/app-vault/Welcome.md\"]" ; $C run open-folder ; $C logs
  ```
- Screenshot: `$A/shots/app-26-unreadable-vault.png`
- Source: `src/renderer/src/store.ts:1661-1666` (`openFolderHere` has no try/catch, unlike `Welcome.tsx:33-45`), `src/renderer/src/components/Panes.tsx:465`.

### 18. Invalid frontmatter gets no warning, and the Properties panel looks empty
- Severity: medium
- Stone: Broken.md has unclosed YAML. The page shows two grey chips, "tags" and "title", while the Properties panel says there are no properties and offers "Add a property". Nothing says the YAML failed to parse, or where.
- VS Code: the YAML or markdown extension underlines the error and adds it to the Problems panel.
- Repro: `$C click "css=.sidebar >> text=Broken frontmatter" ; $C click label=Properties ; $C snapshot | sed -n '/text "Properties"/,$p'`
- Screenshot: `$A/shots/app-19-broken-frontmatter.png`

### 19. The side panel rail is icon-only, and most of its panels have no command or shortcut
- Severity: medium
- Stone: the right rail has 9 icon buttons (Outline, Links, Properties, Relations, Comments, Local graph, Versions, Code, Docs). Their tooltips give only the name, with no shortcut and no description. The tooltip for Outline covers the note's "More actions" (…) button. Only Outline, Properties, Code and Docs exist as commands. Links, Relations, Comments, Local graph and Versions cannot be found in the palette or given a key. ⌘⇧O toggles "the side panel" without choosing which one.
- VS Code: every view has a "View: Show X" or "Focus on X" command that can be bound to a key, and activity-bar tooltips show the key (for example "Explorer (⇧⌘E)").
- Repro: `$C hover label=Outline ; $C shot $A/shots/app-10-rail-hover.png`. Then `$C commands | grep -iE "links|version|comment|graph|relation"` returns nothing.
- Screenshot: `$A/shots/app-10-rail-hover.png`

### 20. Version history can't compare versions, and its wording is inconsistent
- Severity: medium
- Stone: Versions lists "11/30/2026, 5:12:42 PM · 0.2 kB · KEPT", one entry per autosave about 2 s apart. Clicking an entry shows its raw markdown under the list, with no diff against the current note, no way to compare two versions, and no highlight on the entry being previewed. "KEPT" is never explained. Restoring shows the toast "Backup restored." although the panel calls them "Versions". Restore itself is safe: it first keeps the current text as a new version, and ⌘Z undoes it.
- VS Code: the Timeline view opens a side-by-side diff for any entry ("Compare with File" or "Compare with Previous").
- Repro:
  ```
  $C click "css=.sidebar >> text=Welcome" ; $C click css=.cm-content --at bottom
  $C type "First edit." ; sleep 2 ; $C type "Second edit." ; sleep 2
  $C click label=Versions ; $C snapshot | sed -n '/text "Versions"/,$p'
  $C click <the second entry> ; $C shot $A/shots/app-13-version-preview.png
  $C click <its Restore>      # toast: "Backup restored."
  ```
- Screenshot: `$A/shots/app-12-versions.png`, `$A/shots/app-13-version-preview.png`
- Source: `src/renderer/src/store.ts:1617`.

### 21. Clicking a folder's name writes a file into the vault
- Severity: medium
- Stone: clicking the "Projects" folder name (not its chevron) created `Projects/Projects.md` and opened it. "Journal" gave `Journal/Journal.md` the same way. The only warning is in a tooltip. In VS Code, clicking a folder in the explorer only expands it, so this is surprising and leaves files in git or sync.
- VS Code: clicking a folder never writes anything.
- Repro: `$C click "css=.sidebar >> text=Projects" ; $C tree | grep Projects.md`
- Source: `src/renderer/src/components/Sidebar.tsx:287`.

### 22. Keyboard: no way to jump between regions, Tab is caught in the editor, and the Tab order is odd
- Severity: low
- Stone:
  - Focus rings are good: buttons show a 2 px solid outline.
  - Tab order runs: editor tabs → note header → editor → (Escape then Tab, which is undocumented) splitter → right rail → title bar → sidebar tabs → every tree row.
  - Inside the editor, Tab inserts indentation, so a keyboard user who tabs in edits the note.
  - No command or key moves focus to the sidebar, editor or panel. "Focus sidebar" does not exist, and neither does F6.
  - Every sidebar tab and every tree row is its own Tab stop; arrow keys do work within the tree.
  - The editor's textbox has no accessible name, and folder tree items are announced by their count ("1").
- VS Code: ⌘0, ⌘1, ⌃⇧E and F6 move between regions. ⌃⇧M ("Toggle Tab Key Moves Focus") lets Tab move focus out of the editor. Tab stops are roving: one per tree and one per tab list.
- Repro: `$C click "css=.sidebar >> text=Welcome"`, then repeat `$C press Tab` with `$C eval '(document.activeElement.getAttribute("aria-label")||document.activeElement.tagName)'`. Also run `$C snapshot | grep 'treeitem "1"'`.
- Screenshot: `$A/shots/app-24-focus-tree.png`

### 23. Wrong or confusing UI text
- Severity: low
- Stone:
  - Settings says "The palette and ⌘7 still open [Canvas]", but Canvas is bound to ⌘3.
  - Line width says "708px of measure" while the slider value is 700.
  - Footer: "1 pages", and "0 open" (which counts open tasks) sits right below a row of open tabs.
  - "New page" and "New note" both appear on the first screen.
  - Two separate settings are both called "Theme" (Appearance and Themes and plugins).
  - The "Open in new window…" button looks like grey text and is out of line with "Change".
- Repro: `$C press Mod+, ; $C snapshot | grep -E "⌘7|708px|Theme"`. Also `$C snapshot | grep -E "pages|open"`.
- Source: `src/renderer/src/components/SettingsModal.tsx:226`, `src/renderer/src/components/Sidebar.tsx:1173-1174`.

### 24. Theme switching is a blind cycle
- Severity: low
- Stone: the title-bar button cycles System → Limestone → Basalt → Tango with no list and no preview. The palette's only theme command toggles light and dark ("Use the light theme" / "Use the dark theme"), so Tango can't be reached from the palette. The change is instant (good).
- VS Code: "Preferences: Color Theme" (⌘K ⌘T) opens a list that previews each theme as you move through it.
- Repro: run `$C snapshot | grep "Theme:" ; $C click e5` repeatedly. Then `$C commands theme`.

### 25. Unsaved state is barely visible
- Severity: low
- Stone: there is no status bar. "Saved ●" and the word count sit in each note's header, which is good. Autosave after 900 ms means "dirty" is rarely shown. There is no global indicator, and none in the tab like VS Code's ● dot, for a save that failed.
- VS Code: a ● on the dirty tab, a status bar (line and column, encoding, problems), and a save error kept until resolved.
- Repro: `$C snapshot | grep -i saved`.

### 26. The first launch on an empty folder starts with an "it's empty, go elsewhere" message
- Severity: low
- Stone: an empty vault opens with "This folder is empty — Open the folder you actually want to work in". The right rail's 9 panel buttons are all enabled even though no note is open. With no note open, "Export as PDF" is disabled and explains why in its tooltip, which is good.
- VS Code: a Welcome page with Start (New file, Open…, Clone) and Recent.
- Repro: `$C launch --restart --fresh --no-build` (no `--vault`), then `$C shot $A/shots/app-01-firstrun.png`.
- Screenshot: `$A/shots/app-01-firstrun.png`

---

## Already as good as VS Code
- Settings apply immediately (theme, font size, typeface), with no Save button.
- Theme switching is instant and covers the whole UI.
- Restoring a version first keeps the current text as a new version, and ⌘Z undoes the restore.
- Empty trash asks first, inline ("This cannot be undone").
- Restore from trash works and says where the note went.
- An open note changed on disk with no local edits reloads silently and correctly.
- A real save conflict never overwrites: the other version is kept as a conflict copy.
- Toasts: errors use `role=alert`, their text is selectable, they have a Copy button, hovering pauses the timer, duplicates merge with ×N, and "Dismiss all" exists.
- Visible 2 px focus rings on buttons. The Settings and palette dialogs trap focus and give it back on close. The tree supports arrow keys.
- The Welcome card finds the iCloud and OneDrive folders and explains plain markdown files clearly.
- The keybinding editor records a pressed chord (you never type "Mod"), allows several chords per command, and resets per command.
- The menu bar mirrors the commands with their accelerators. View has Actual Size, Zoom In and Zoom Out.
- "Open folder in new window" and the multi-window set-up work.
- Word count and the save state are shown for each note.

---

## stone-ctl problems
1. `type 'A\nB'` inserts a literal backslash-n, but help says "`\n` presses Enter". The CLI doesn't unescape `\n`, so a real newline (`$'A\nB'`) is needed. This left "\nFirst edit." in my fixture.
2. Actions that reload or close the window report errors even when they worked. `press Mod+O` after a dialog answer prints "Execution context was destroyed."; `press Mod+W` prints "target closed while handling command"; `run open-folder` prints "error: Error".
3. When the app dies during a command (finding 3), stone-ctl prints a raw stack trace (`SyntaxError: Unexpected end of JSON input at stone-ctl.mjs:148`) instead of saying the app crashed. The first time, `status` and `quit` then said "Stone is not running" while the Electron main process was still alive and holding `user-data/SingletonLock`, and `kill -9` was needed. (The launch timeouts I saw later, 17:18–17:30, came from the lead's temporary stone-ctl change to a copied Electron bundle, which has since been reverted. They are not a Stone or stone-ctl finding. After the revert, launch works normally.)
4. `logs` often shows just `error: Error`, with no message or stack.
5. `popup` returned `{"items": null}` after a right-click that opened Stone's in-page context menu. That is correct, but a short note saying "the menu is in the page; use snapshot" would help.

Scratch files left behind: `$A/settings-corrupt.json`, `$A/userdata-broken-copy/`, `$A/locked-vault/` and `$A/launch-out.txt`. I couldn't delete them because a hook blocks `rm -rf`. My Stone instance is quit.
