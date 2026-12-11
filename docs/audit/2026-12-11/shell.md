# Stone usability audit: the terminal, the file tree's selection, vault settings and the window's panels (vs VS Code)

Audited 2026-12-11 against the working tree, headless through `stone-ctl`. Decisions checked: 104, 113, 116, 118,
119, 121, 122, 131, 140, 141.

Fixture vault `<audit>/vault` (each note an H1 and one line): `Alpha.md`, `Beta.md`, `Inbox.md` (links `[[Website]]`,
`[Old](Archive/Old.md)`); `Projects/Website.md` (links `[[Draft]]`), `Projects/Roadmap.md`, `Projects/Ideas/Draft.md`;
`Archive/Old.md`, `Archive/Older.md`; `Daily/2026-12-10.md`, `Daily/2026-12-11.md`; `Empty/`. A second vault
`<audit>/vault2` holds `Other.md`.

```
cd /Users/rubenhayrapetyan/Downloads/Code/stone
A=<audit>; export STONE_CTL_DIR=$A/session
C(){ node scripts/stone-ctl.mjs "$@"; }       # zsh does not split "$C"
C launch --fresh --no-build --vault $A/vault  # 1280×820; the terminal runs the user's zsh -l
```
To accept a confirm dialog, run `$C dialogs --answer 0` before the action.

Counts: 3 high, 9 medium, 10 low.

---

### 1. Ctrl+Shift+` never opens a terminal
- Severity: high
- Stone: the key arrives as `key "~", code "Backquote"`, so the chord reads Ctrl+Shift+~ and matches nothing. The
  tooltip, the palette and decision 104 advertise Ctrl+Shift+`. The + button and the palette command work. No
  scenario presses this key.
- Expected: decision 104, "Ctrl+Shift+` opens another terminal", as in VS Code.
- Repro:
  ```
  $C press 'Ctrl+`'
  $C eval "window.__k=[]; addEventListener('keydown', e=>__k.push(e.key+' '+e.code), true); 1"
  $C press 'Ctrl+Shift+`'
  $C eval "__k"                                                          # [..., "~ Backquote"]
  $C eval "document.querySelectorAll('.terminal-panel__tab').length"     # still 1
  ```
- Source: `lib/keys.ts:22-36` `keyName` reads only letters, digits and Minus from `event.code`; Backquote falls
  through to `event.key`. Binding: `terminal-commands.ts:16`.

### 2. Rows hidden by Collapse all or by the filter stay selected, and Delete trashes them
- Severity: high (recoverable from the vault trash; Undo for 10 s)
- Stone: select two notes in Projects, Collapse all folders, Cmd-click Beta: only Beta looks selected; Delete asks
  "Move 3 items to the trash?" and trashes the hidden two. Filtering hides selected rows the same way.
- Expected: VS Code drops collapsed-away rows from the selection, and its dialog lists the files.
- Repro:
  ```
  $C click "label=Expand Projects"
  $C click "css=[data-treerow][data-path='Projects/Website.md']"
  $C click "css=[data-treerow][data-path='Projects/Roadmap.md']" --mods Mod
  $C click "label=Collapse all folders"
  $C click "css=[data-treerow][data-path='Beta.md']" --mods Mod
  $C eval "[...document.querySelectorAll('[data-treerow][aria-selected=true]')].map(e=>e.dataset.path)"   # ["Beta.md"]
  $C press Delete                                                        # "Move 3 items to the trash?"
  ```
- Source: `lib/tree-multi.ts:42` `actedOn` acts on all of `selection.rows`; `components/tree-select.ts:24` builds the
  visible order but never prunes the selection with it.

### 3. Shift-click on a favourite's tree row selects up into Favourites
- Severity: high
- Stone: Favourites and the tree share one list of `[data-treerow]` rows. With Inbox starred, click `Archive/Old`,
  Shift-click Inbox's tree row: the range runs to the Favourites copy (Inbox, Archive, Alpha, Beta, Old); Delete
  asks "Move 2 items…": Inbox and the whole Archive folder.
- Expected: the range runs from the row last clicked to the row Shift-clicked.
- Repro:
  ```
  $C call openNote '"Inbox.md"'; $C click "label=Add to favourites"
  $C click "label=Expand Archive"; $C click "css=[data-treerow][data-path='Archive/Old.md']"
  P=$($C eval "(()=>{const r=[...document.querySelectorAll(\"[data-treerow][data-path='Inbox.md']\")][1].getBoundingClientRect(); return Math.round(r.x+40)+','+Math.round(r.y+r.height/2)})()" | grep value | sed 's/.*"value": "\(.*\)".*/\1/')
  $C click "$P" --mods Shift
  $C eval "[...document.querySelectorAll('[data-treerow][aria-selected=true]')].map(e=>e.dataset.path)"
  ```
- Source: `lib/tree-multi.ts:29-30` `findIndex` finds the first row with that path (the favourite);
  `components/tree-select.ts:24-27` puts favourite rows into the tree's order.

### 4. Undoing a hand edit to the app's settings.json is ignored, then overwritten
- Severity: medium
- Stone: hand-edit `editorFontSize` 13 → 20: Stone shows 20. Edit back to 13: Stone stays on 20, because the file
  matches text Stone wrote earlier and is taken for Stone's own save. The next change in Stone writes 20 back.
- Expected: decision 113, hand edits stick.
- Repro:
  ```
  F=$A/session/user-data/settings.json; $C call updateSettings '{"editorFontSize": 13}'
  sed -i '' 's/"editorFontSize": 13/"editorFontSize": 20/' $F; sleep 2; $C state settings | grep editorFontSize   # 20
  sed -i '' 's/"editorFontSize": 20/"editorFontSize": 13/' $F; sleep 3; $C state settings | grep editorFontSize   # still 20
  $C call updateSettings '{"spellcheck": true}'; grep editorFontSize $F                                         # 20
  ```
- Source: `main/settings-watch.ts:26`, `main/settings.ts:126-131` `writtenByStone` matches any recent write, not
  just the latest; the same check at `settings.ts:146`.

### 5. Shells live on, unseen, after a page reload or vault switch
- Severity: medium
- Stone: shells end only when the window's webContents is destroyed. A vault switch or crash recovery reloads the
  page; the old shells keep running with no tab. After a crash and two switches the only tab was "zsh 5", with five
  zsh children under Stone.
- Expected: decision 104, each shell ends with its window; VS Code ends a window's terminals when another folder
  opens in it.
- Repro:
  ```
  $C press 'Ctrl+`'; $C call openVault "\"$A/vault2\""; $C press 'Ctrl+`'
  $C eval "[...document.querySelectorAll('.terminal-panel__tab')].map(t=>t.textContent)"     # ["zsh 2"]
  ```
- Source: `main/ipc.ts:1411-1420`, `lib/vault-switch.ts:26`, `main/crash-recovery.ts:13`.

### 6. Ghost folders, and missing empty folders, after changes outside Stone
- Severity: medium
- Stone: a folder deleted outside Stone stays in the tree ("0 notes"); renaming `Projects/Ideas` to `Thoughts`
  outside shows a ghost Ideas and the real Thoughts; an empty folder made outside never appears; "Move N items to…"
  lists the ghosts; "Rebuild the vault index" changes nothing; only a relaunch fixes it.
- Expected: the tree follows the folders on disk; decision 116, empty folders shown.
- Repro:
  ```
  mv $A/vault/Projects/Ideas $A/vault/Projects/Thoughts; mkdir $A/vault/EmptyOutside; mv $A/vault/Empty $A/Empty-out
  sleep 3; $C state folders; $C run reindex; sleep 2; $C state folders   # stale both times
  ```
- Source: `main/vault/store.ts:388-392` no watcher event calls `refreshFolders` (`:1167`); `unlinkDir` unhandled;
  `folders()` (`:1162`) returns the cache.

### 7. A renamed or moved favourite drops out of Favourites
- Severity: medium
- Stone: F2-renaming a starred note removes it from Favourites; `.stone/settings.json` keeps the old path. Moves,
  folder renames and outside renames the same.
- Expected: favourites follow the note, as tabs do (decision 114).
- Repro: `$C call openNote '"Inbox.md"'; $C click "label=Add to favourites"`; focus Inbox's tree row;
  `$C press F2; $C press Mod+A; $C type 'Renamed\n'; cat $A/vault/.stone/settings.json` → still "Inbox.md".
- Source: `store.ts:1537` `toggleFavorite` is the only writer of `favorites`.

### 8. The terminal panel has no height limit
- Severity: medium
- Stone: dragging its top edge to the toolbar gives 812 px in an 820 px window; the note pane is 0 px and the
  panel's bottom (863) runs past the window, the prompt off-screen. At 600×400 the default 260 px leaves the note
  61 px.
- Expected: VS Code keeps a minimum editor height and clamps the panel.
- Repro:
  ```
  $C press 'Ctrl+`'; $C drag "css=.terminal-panel__resize" "640,5" --steps 10
  $C eval "JSON.stringify([document.querySelector('.panes').getBoundingClientRect().height, document.querySelector('.terminal-panel').getBoundingClientRect().bottom, innerHeight])"   # [0,863,820]
  ```
- Source: `terminal-state.ts:98` `setTerminalHeight`.

### 9. A side panel opened in a narrow window spills off-screen
- Severity: medium
- Stone: at 760×500 the panel folds to its rail (decision 122); clicking Links opens a 338 px panel spanning
  498–836 in a 760 px window; its close button and rail are off-screen.
- Repro:
  ```
  $C call openNote '"Projects/Website.md"'; $C resize 760x500; $C click "label=Links"
  $C eval "JSON.stringify([innerWidth, document.querySelector('.inspector__rail').getBoundingClientRect().left])"   # [760,799]
  ```
- Source: `lib/panel-fold.ts` folds only on resize; nothing limits the width when it opens.

### 10. The vault's settings.json rejects comments and trailing commas
- Severity: medium
- Stone: a comment or trailing comma gives "The vault's settings.json can't be read (Expected property name…)" and
  the whole file is ignored. The app's own settings.json reads around both. Starring a note meanwhile fails with a
  bare "Expected property name or '}' in JSON at position 4", not naming the file.
- Expected: VS Code reads both as JSON with comments; decision 113 made the app's file tolerant.
- Repro:
  ```
  mkdir -p $A/vault/.stone
  printf '{\n  // where new notes go\n  "inboxFolder": "Projects",\n}\n' > $A/vault/.stone/settings.json
  sleep 2; $C state settings | grep inboxFolder                     # "Notes"
  $C call openNote '"Projects/Website.md"'; $C click "label=Add to favourites"
  ```
- Source: `shared/settings-layers.ts:35`, `main/vault-settings.ts:56` use `JSON.parse`; compare
  `main/settings-file.ts:21`.

### 11. Trashing several rows reports success after a failure
- Severity: medium
- Stone: Alpha, Beta, Inbox selected, Beta deleted outside Stone, Delete: an error naming the trash file, then "3
  items moved to the vault trash." though only Alpha moved; Undo says "Restored 1 items."
- Repro:
  ```
  $C click "css=[data-treerow][data-path='Alpha.md']"
  $C click "css=[data-treerow][data-path='Beta.md']" --mods Mod
  $C click "css=[data-treerow][data-path='Inbox.md']" --mods Mod
  rm $A/vault/Beta.md; sleep 1.5; $C dialogs --answer 0; $C press Delete; ls $A/vault
  ```
- Source: `tree-bulk.ts:60-68` one `try` around the loop, toast counts `rows.length`; `lib/errors.ts:20` names the
  trash destination.

### 12. A shell that fails to start gives no feedback
- Severity: medium
- Stone: with `$SHELL` pointing at a missing program, Ctrl+` gives no tab and no message. A shell exiting with an
  error (`exit 3`) also closes its tab silently.
- Expected: VS Code says the process failed to launch, or terminated with exit code 3.
- Source: `terminal-state.ts:113` ignores the exit code; `main/terminal.ts:58-63`.

### 13. The multi-row trash dialog doesn't name the rows (low) — `tree-bulk.ts:52-55`.
### 14. Escape doesn't clear a multi-selection; Cmd+A doesn't select all rows (low) — `lib/tree-keys.ts:57-121`.
### 15. After trashing from the tree, focus drops to the page and Cmd+Z doesn't undo (low) — `tree-bulk.ts:49-69`.
### 16. Folders that appear while Stone runs come in expanded (low) — `components/tree-collapse.ts:13-21`.
### 17. "New terminal in this note's folder" opens in the home folder when that folder is gone (low) — `main/terminal.ts:44`.
### 18. Errors about the vault settings file stay after it is fixed (low; may be decision 122's errors that stay).
### 19. Settings doesn't show that a value comes from the vault's file, and editing it writes that file (low).
### 20. Two quick Ctrl+` presses open two terminals (low; synthetic events only) — `terminal-state.ts:84-88`.
### 21. "Move N items to…" silently skips a folder that can't move into itself (low) — `tree-multi.ts:48-50`.
### 22. Terminal tabs can't be reached by keyboard; no command switches or clears a terminal (low; ⌘K opening the
palette in a terminal is decision 104).

Working as promised: terminal typing, 30,000 lines of output, hiding mid-output, closing tabs and `exit`;
Cmd-click, Shift-click, Shift+Arrow, Delete with one Undo, dragging several rows, the two-item menu, F2 with several
selected, selection in the filtered list; the vault settings file written, changed or deleted while Stone runs
picked up within 2 s, keys a vault may not set named and ignored; nested notes in new folders load (141); an open
note deleted or renamed outside Stone shows "Deleted on disk"; at 600×400 the side panel folds and comes back.
