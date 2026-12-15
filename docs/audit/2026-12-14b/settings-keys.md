# Stone usability audit: settings, themes, key bindings, menus and keyboard-only use (vs VS Code and Obsidian)

Audited 2026-12-14 against the working tree (86907b3, the existing build, `--no-build`), headless through `stone-ctl`.

Fixture vault `<audit>/vault`, made by `<audit>/make-vault.py`: `Welcome.md` (headings, two wikilinks, a task due today,
a Python block, a long paragraph), `Ideas.md` (frontmatter), `Links.md` (links to `Docs/Sample.pdf` and
`Boards/Main.canvas`), `Projects/Plan.md`, `Projects/Notes.md`, `code/script.py`, `Boards/Main.canvas` (a text card, a
card for Ideas, an arrow), `Docs/Sample.pdf` (one page), `Themes/Rose.css` and `Themes/Faint.css` (vault themes),
`Snippets/wide.css` (a CSS snippet). The script also makes `<audit>/vault2` (`Other.md` and an unrelated
`Themes/Rose.css`) and `<audit>/pdfs/Sample.pdf`, a folder to watch so that a PDF opens in a pane. A vault's own
settings are written by hand into `vault/.stone/settings.json` where a finding needs them.

```
cd /Users/rubenhayrapetyan/Downloads/Code/stone
A=<audit>; export STONE_CTL_DIR=$A/session
C="node scripts/stone-ctl.mjs"
python3 -I $A/make-vault.py $A/vault
$C launch --fresh --no-build --vault $A/vault
# What has the keyboard, and which dialogs are open.
focused() { $C eval '(e => e.tagName + " " + (e.getAttribute("aria-label") || e.textContent.trim().slice(0, 30)))(document.activeElement)'; }
dialogs() { $C eval '[...document.querySelectorAll("[role=dialog]")].map(d => d.getAttribute("aria-label"))'; }
```
`$A/contrast.js` measures WCAG ratios of the elements named in `window.__sels`, blending alpha colours over the real
ground; `$A/measure.sh` runs it over the tree, footer, status text and title bar of the current theme. A PDF pane needs
the watched folder: `$C dialogs --answer "[\"$A/pdfs\"]"; $C run library-add-folder`, then `Mod+P`, `Sample`, Enter.
`press` sends keys to the page only, so a key that a page leaves alone and the native menu bar would then take (finding
3) is reached through `menu`.

Counts: 1 high, 12 medium, 9 low.

---

### 1. A canvas card cannot be reached from the keyboard
- Severity: high
- Stone: in the canvas view, Tab goes from the title bar to the board list, "+ Canvas", the three add-card buttons,
  then four "Connect from the top/right/bottom/left" ports per card. The cards themselves are never focused. The ports
  stay invisible while focused (opacity 0), take a drag only, and Enter on one does nothing. No key selects, opens,
  edits or moves a card: the board's only key handler takes Delete, Backspace and Escape, which act on a card already
  selected with the mouse. F6 and Shift+F6 skip the board (finding 9).
- Expected: VS Code's rule that every part of the window is reachable by Tab or F6, which decisions 125 and 175 applied
  to the tree and the terminal. A card should take focus (one Tab stop for the board, the arrows between cards), with
  Enter to edit a text card or open a file card, Delete to remove it and the arrows to nudge it. Ports that work only by
  drag should not be Tab stops.
- Repro:
  ```
  $C run view-canvas
  cp $A/vault/Boards/Main.canvas $A/before.canvas
  for i in $(seq 1 16); do $C press Tab; focused; done   # title bar ×5, Main, Canvas, Text card, File card, Web page card, then "Connect from …"
  $C eval 'getComputedStyle(document.activeElement).opacity'                         # "0"
  $C eval 'document.querySelector(".cnode__port--right").focus()'; $C press Enter
  cmp $A/before.canvas $A/vault/Boards/Main.canvas                                    # unchanged, nothing selected
  ```
- Source: `CanvasView.tsx:648`, the `.cnode` element has no `tabIndex` or key handler; `CanvasView.tsx:427-444`, the
  window handler takes Delete, Backspace and Escape only.

### 2. A settings file edited by hand reaches the store but the window keeps the old theme, size, vault theme and snippets
- Severity: medium
- Stone: with Stone running, change `"theme"` and `"editorFontSize"` in `settings.json`, by hand or in Stone's own
  "Open the settings file" pane with ⌘S. Within two seconds `state settings` has the new values and Settings marks them
  ("High contrast light", "22px"), but the window keeps its theme at 16 px. The same for `activeTheme` and
  `cssSnippets`: after a broken settings file was fixed on disk, the store held its theme, vault theme and snippet, while
  the window showed the defaults, with no vault theme and no snippet. Only a relaunch or a change made in Settings draws
  them.
- Expected: decision 113, "Hand edits to the app's settings.json stick … a watcher tells the windows to read the
  settings again", and decision 84's settings file opened in Stone; VS Code applies an edit to settings.json as soon as
  the file is saved.
- Repro:
  ```
  S=$A/session/user-data/settings.json
  sed -i '' -E 's/"theme": "[a-z-]+"/"theme": "contrast-light"/; s/"editorFontSize": [0-9]+/"editorFontSize": 22/' $S
  node -e "setTimeout(()=>{},2500)"
  $C state settings | grep -E '"theme"|editorFontSize'     # "contrast-light", 22
  $C eval '[document.documentElement.dataset.theme, document.documentElement.style.getPropertyValue("--editor-size")]'   # unchanged, "16px"
  $C press Mod+,                                            # "High contrast light" selected and "22px", over the old theme
  ```
- Source: `settings-sync.ts:15-19` answers a change with `useStone.setState({ settings })` alone; `applyThemeAttribute`,
  `applyEditorSize`, `applyTheme` and `applyCssSnippets` run only in `boot` (`store.ts:762-787`) and in `updateSettings`
  (`store.ts:1946-1947`).

### 3. A shortcut pressed in a dialog still runs through the menu bar: ⌘W in Settings closes the tab behind it
- Severity: medium
- Stone: with a dialog open, the page's key handler returns from a key it holds back without `preventDefault` (code).
  On macOS, Chromium then hands an unhandled ⌘ key to the menu bar, whose items carry live accelerators; `menu.ts` says
  as much about ⌘W. Through the menu, what those keys run: with Settings open, "Close this tab" (⌘W) closes the note's
  tab behind Settings; "Create a note" (⌘N) opens the New note dialog over Settings; "Go to a file" (⌘P) opens quick
  open over it; "Toggle the sidebar" hides the sidebar behind it.
- Expected: the rule decision 531 gave the canvas, "a key pressed in a dialog stays there", and `key-dispatch.tsx`'s
  own rule that a dialog owns the keyboard; VS Code's ⌘W in Settings closes Settings. A held key should be stopped in
  the page, or the menu's commands should refuse while a dialog is open.
- Repro:
  ```
  $C call openNote '"Welcome.md"'; $C press Mod+,
  $C menu "File > Close this tab"; $C state settingsOpen panes      # settingsOpen true, the pane's tabs []
  $C menu "File > Create a note"; dialogs                            # ["Settings","New note"]
  ```
- Source: `key-dispatch.tsx:19` (`heldByDialog`) and `:84`, which returns before the `preventDefault` at `:94`;
  `menu.ts:148` gives each item its command's accelerator, and `menu.ts:161-162` notes that the page leaves keys alone
  while a dialog is open.

### 4. In the palette, Go to file and the theme picker, Tab onto a row leaves Escape and the arrows dead
- Severity: medium
- Stone: ⌘K, then Tab: focus moves from the field to the first row, a button. From there Escape (pressed three times)
  leaves the palette open, the arrows don't move, and Enter runs the focused row: with "Open the settings file" first,
  it opened the settings file. Shift+Tab back to the field and Escape closes it. Go to file (⌘P) and Choose a theme
  (focus on the option "System") do the same.
- Expected: VS Code's quick pick closes on Escape wherever focus is inside it, and keeps the arrows working.
- Repro:
  ```
  $C call openNote '"Welcome.md"'; $C click 'css=.cm-content'
  $C press Mod+K; $C press Tab; focused                           # BUTTON, a row
  $C press Escape; $C press Escape; $C press Escape; dialogs      # ["Command palette"]
  $C press ArrowDown; focused                                     # the same row
  $C press Shift+Tab; $C press Escape; dialogs                    # []
  $C press Mod+P; $C press Tab; $C press Escape; dialogs          # "Go to file"
  ```
- Source: the keys are handled on each picker's input only (`CommandPalette.tsx:186`, `QuickOpen.tsx:285`,
  `ThemePicker.tsx:82`), and the rows are buttons in the Tab order.

### 5. The "Line width" slider changes nothing
- Severity: medium
- Stone: Settings › Appearance › Line width writes `editorWidth` (708 by default, 560 to 1000) and says "708px of
  measure.", but the note's width does not move: with the sidebar and panel hidden, the content was the same width at
  560 and at 1000. Only the text size changes the measure.
- Expected: the row's own words; Obsidian's "Readable line length" and VS Code's `editor.wordWrapColumn` change the
  page.
- Repro:
  ```
  $C call openNote '"Welcome.md"'; $C run toggle-panel; $C run toggle-sidebar
  for w in 560 1000; do $C call updateSettings "{\"editorWidth\":$w}"; $C eval 'Math.round(document.querySelector(".cm-content").getBoundingClientRect().width)'; done   # the same both times
  ```
- Source: `NoteView.tsx:186` sets `--measure` from `editorWidth`; no stylesheet reads `var(--measure)`. The page uses
  `--page-measure: calc(44.25 * var(--editor-size))` (`tokens.css:88`).

### 6. Closing the theme picker or Recent vaults leaves the keyboard nowhere
- Severity: medium
- Stone: from the note, Choose a theme (⌘K ⌘T, the palette's "Choose a theme…" or `run choose-theme`), then Escape or
  Enter: focus is on BODY, and typing goes nowhere until the note is clicked. Open a recent vault (Ctrl+R) then Escape:
  the same. ⌘K, ⌘P and Settings give focus back to the note.
- Expected: decision 40's rule that closing a dialog gives focus back where it was, and decision 47.
- Repro:
  ```
  $C call openNote '"Welcome.md"'; $C click 'css=.cm-content'
  $C run choose-theme; $C press Escape; focused     # BODY
  $C type zz; $C doc | head -2                      # unchanged
  $C click 'css=.cm-content'; $C press Ctrl+R; $C press Escape; focused   # BODY
  ```
- Source: the field has `autoFocus` (`ThemePicker.tsx:77`, `RecentVaults.tsx:68`, and the canvas's
  `CanvasFilePicker.tsx:76`, not tried), which moves focus before `useFocusTrap` records where it came from: the fault
  decision 40 fixed in Settings with `data-autofocus`.

### 7. A two-key shortcut whose first key opens a dialog is accepted but never runs
- Severity: medium
- Stone: in Settings › Keyboard, record ⌘P then ⌘J for "Open the trash": it is saved as `Mod+P Mod+J` with no warning.
  Pressing it opens Go to file and the ⌘J is lost; the trash never opens. ⌘N ⌘J opens the New note dialog the same way.
  ⌘1 ⌘J, whose first key opens no dialog, works. The "can't be pressed" warning covers only a second key without ⌘.
- Expected: decision 127 calls a pair unpressable only when its second key lacks ⌘, and its tests hold that "every
  pressable pair runs"; VS Code waits for the second key of a chord before running the first key's own command.
- Repro:
  ```
  $C run keyboard-shortcuts; $C type trash; $C click 'label=Add a shortcut for Open the trash'
  $C press Mod+P; $C press Mod+J; $C snapshot --root 'css=[role=dialog]' | grep -A3 '"Open the trash"'   # "⌘P ⌘J", no warning
  $C press Escape; $C press Escape; $C call openNote '"Welcome.md"'; $C click 'css=.cm-content'
  $C press Mod+P; $C press Mod+J; dialogs; $C state view     # ["Go to file"], "notes"
  ```
- Source: `key-dispatch.tsx:65`, a pair's second key is dropped when `heldByDialog`, and the dialog is the one its first
  key just opened; `KeybindingSettings.tsx` `unreachableText` asks only whether the second key has ⌘.

### 8. The app menu never greys an item, and its note items act on what is hidden
- Severity: medium
- Stone: no item is ever disabled. With no note open: Save, Export as Markdown, Pin this tab, Run the code block, Fold
  everything and Show the outline do nothing and say nothing; Export as HTML says "Open a note first." With a PDF in front, Export as HTML and as Markdown say "That note is no longer in the
  vault." With a board in front of an open note, Pin this tab pins the note's hidden tab and Split the editor splits it,
  with nothing on screen to show either.
- Expected: VS Code and macOS grey what doesn't apply, as decision 39 has Stone's context menus "offer only what
  applies"; a menu command acts on what is in front.
- Repro:
  ```
  $C run close-all-tabs; $C menu --json | grep -o '"enabled":false' | wc -l    # 0
  $C menu "File > Export this note as Markdown"                                 # nothing
  $C menu "File > Export this note as HTML"                                     # "Open a note first."
  $C call openNote '"Links.md"'; $C run view-canvas
  $C menu "File > Pin this tab"; $C menu "View > Split the editor"; $C state panes   # Links pinned, two panes, behind the board
  ```

### 9. Outside the notes view F6 only reaches the status bar, and in the notes view it lands on "Close panel"
- Severity: medium
- Stone: in the canvas, views, documents and trash views, F6 and Shift+F6 go to "0 errors, 0 warnings" and stay there;
  the view itself is never a region, so the keyboard must Tab through the title bar to reach it. In the notes view, F6's
  side panel stop is the panel's Close button, so the next Enter closes the panel instead of entering it.
- Expected: decision 125 has F6 move "between the file tree, the note, the side panel and the status bar, as in VS
  Code", and names nothing for the other views; VS Code's F6 visits every visible part and lands inside it.
- Repro:
  ```
  $C run view-canvas; $C press F6; focused; $C press F6; focused; $C press Shift+F6; focused   # status bar each time
  # the same after run view-views, view-library, view-trash
  $C run view-notes; $C call openNote '"Welcome.md"'; $C run toggle-panel; $C click 'css=.cm-content'
  $C press F6; focused                                                         # "Close panel"
  ```
- Source: `lib/focus-regions.ts`, `REGIONS` is tree, note, terminal, panel and status.

### 10. Find, Replace, bold and the editor's other keys are still neither commands nor in the shortcuts list (still broken: tools 7, app 7)
- Severity: medium
- Stone: as the second audit found, the palette's "find" lists only "Find references", the Edit menu has no Find, and
  Settings › Keyboard has no Find, Replace, Bold, Italic, Select line or Add cursor ("bold", "find", "cmd d" find
  nothing). Binding ⌘F to "Open the trash" and ⌘B to "Move this note to the trash" shows no clash; in a note ⌘F still
  opens the find bar and ⌘B still bolds, while ⌘F from the tree opens the trash.
- Expected: VS Code lists every editor key in Keyboard Shortcuts, warns of a clash and lets one win; Obsidian's hotkeys
  include its editor commands.
- Repro:
  ```
  $C call updateSettings '{"keybindings":{"view-trash":["Mod+F"]}}'
  $C run keyboard-shortcuts; $C type bold                 # nothing listed
  $C press Escape; $C press Escape; $C call openNote '"Welcome.md"'; $C click 'css=.cm-content'
  $C press Mod+F; $C state view                           # "notes", the find bar is open
  $C press Escape; $C run focus-tree; $C press Mod+F; $C state view   # "trash"
  $C menu | grep -ci find                                 # 0
  ```

### 11. A vault theme and CSS snippets chosen in one vault are applied, by path, in every other (still broken in part: app 9)
- Severity: medium
- Stone: Settings › Themes and plugins calls it "Vault theme", but `activeTheme` and `cssSnippets` live only in the app's
  settings. Opening `vault2`, which has an unrelated `Themes/Rose.css`, applies that file; Settings lists
  `Snippets/wide.css` as an active snippet though `vault2` has no such file, and removing it there removes it for the
  first vault too. A vault's own settings file can't hold either key: "The vault's settings.json sets activeTheme,
  cssSnippets, which a vault can't set or set that way; they are ignored." Decision 122 moved
  favourites into the vault and left these two.
- Expected: Obsidian keeps the theme and snippets per vault (`.obsidian/appearance.json`); a choice named for the vault
  belongs to it.
- Repro:
  ```
  $C call updateSettings '{"activeTheme":"Themes/Rose.css","cssSnippets":["Snippets/wide.css"]}'
  $C launch --restart --no-build --vault $A/vault2
  $C eval 'document.querySelector("#stone-theme").textContent'                    # vault2's own Rose.css
  $C press Mod+,; $C snapshot --root 'css=[role=dialog]' | grep -A3 'CSS snippets'  # "Snippets/wide.css remove"
  ```
- Source: `shared/settings-layers.ts`, `VAULT_KEYS` has neither key.

### 12. Limestone and Tango draw the file tree and the status text below 4.5:1
- Severity: medium
- Stone: measured with `getComputedStyle`, alpha blended over the real ground. Limestone: folder names in the tree
  2.76:1, note names and "New note" 4.07:1, "Saved", the tree's counts, the sidebar's footer, the search placeholder and
  the title bar's ⌘K hint 1.96 to 2.02:1, the title bar's "Search or jump to…" 2.67:1, section headings 2.76:1, the
  status bar 3.87:1. Tango: folder names 3.55:1, "Saved" 2.35:1, footer and counts 2.41:1, placeholder 2.21:1. Basalt's
  faintest text is 2.86 to 2.91:1. The high-contrast themes are 10:1 or more throughout.
- Expected: WCAG AA's 4.5:1 for text, at least for the names in the file tree; VS Code's Light+ draws the explorer's
  names in full text colour and keeps faint colours for decoration.
- Repro:
  ```
  $C call openNote '"Welcome.md"'; $C call updateSettings '{"theme":"light"}'; $A/measure.sh
  $C call updateSettings '{"theme":"tango"}'; $A/measure.sh
  ```
- Source: `tokens.css:144-146`, `--text-muted` 65%, `--text-faint` 50% and `--text-ghost` 36% of the text colour; tree
  folder names are drawn in the faint colour and note names in the muted one.

### 13. Files opened by a command don't get the keys: both settings files and a PDF from Go to file
- Severity: medium
- Stone: "Open the settings file" and "Open this vault's settings file", from the palette, the Tools menu or `run`, open
  the file in a tab and leave focus on BODY: typing does nothing until the file is clicked. A PDF opened from Go to file
  is left the same way.
- Expected: decision 161 gave code and text files opened from Go to file the keys, as a note gets them (decision 47).
- Repro:
  ```
  $C call openNote '"Welcome.md"'; $C click 'css=.cm-content'
  $C press Mod+K; $C type 'settings file'; $C press Enter; focused   # BODY
  $C run open-vault-settings-file; focused                           # BODY
  # watch $A/pdfs as above, then
  $C press Mod+P; $C type Sample; $C press Enter; focused             # BODY
  ```

### 14. Tango's focus ring is below 3:1 (low)
- `--focus-ring` is the accent `#3465a4`: 2.13:1 on Tango's editor ground, 2.32:1 on the sidebar, 2.67:1 on the title
  bar. Basalt's (4.2 to 4.9) and Limestone's (3.2 to 3.9) pass; decision 106 holds the high-contrast rings to 3:1.
- Repro: `$C call updateSettings '{"theme":"tango"}'; $A/measure.sh` prints `--focus-ring` and the grounds;
  `$C run focus-tree; $C shot $A/tango-tree-focus.png` shows it.

### 15. The palette, the start page and a tooltip show a key another command has taken (low)
- Bind ⌘P to "Open the trash": ⌘P opens the trash, the menu drops it from Go to a file (decision 167), but the palette
  still lists "Go to a file ⌘P", the start page "Go to a file ⌘P", and the breadcrumb's tip "Open another file in this
  pane (⌘P)", which is written into the code.
- Repro: `$C call updateSettings '{"keybindings":{"view-trash":["Mod+P"]}}'; $C press Mod+K; $C type file;
  $C snapshot --root 'css=[role=dialog]' | grep 'Go to a file'; $C press Escape; $C run close-all-tabs;
  $C snapshot | grep -A1 '"Go to a file"'`.
- Source: `CommandPalette.tsx:91` and `StartPage.tsx:33` show `keysFor(command)`, the command's own keys;
  `NoteView.tsx:499` and `DocumentPane.tsx:100` write ⌘P.

### 16. "Week starts on Monday" and `accentHue` do nothing (low, code for the first)
- The switch says it "Affects the month grid and week view"; the calendar went in da20c66 and nothing reads
  `weekStartsOn` now (`monthGrid` is never called, and Quick add parses dates without it). `accentHue` in settings.json
  has never been read: set to 0, `--accent` stays `#2383e2`, and Settings offers no accent colour, as Obsidian does.
- Repro: `$C call updateSettings '{"accentHue":0}'; $C eval 'getComputedStyle(document.documentElement).getPropertyValue("--accent")'`.

### 17. Escape doesn't close the New note or rename dialog once a button has focus (low)
- ⌘N, Tab to Cancel, Escape: the dialog stays; only Escape in the field closes it. The same dialog names folders,
  renames notes and tags.
- Repro: `$C press Mod+N; $C press Tab; $C press Escape; dialogs` → `["New note"]`.
- Source: `PromptDialog.tsx:47-48`, Escape is handled on the input.

### 18. Dismissing a toast from the keyboard leaves the keyboard nowhere (low)
- Tab from the status bar reaches a toast's buttons ("Dismiss all", then each toast's own); Enter on a toast's
  Dismiss removes it and focus falls to BODY rather than to the next toast or back where it was.
- Repro: `$C call toast '"Saved elsewhere"'; $C eval 'document.querySelector(".toast__close").focus()';
  $C press Enter; focused` → BODY.

### 19. Adding a key a command already has doubles it, and removing either copy unbinds the command (low)
- "Add a shortcut for Go to a file", ⌘P, Enter: two "⌘P" chips, `"go-to-file": ["Mod+P","Mod+P"]`. Clicking one
  removes both: `"go-to-file": []`, so ⌘P does nothing until Reset.
- Repro: `$C run keyboard-shortcuts; $C type 'go to a file'; $C click 'label=Add a shortcut for Go to a file';
  $C press Mod+P; $C press Enter; grep -A3 keybindings $A/session/user-data/settings.json`.

### 20. The "Vault theme" list has no accessible name (low)
- The only unnamed control found in Settings, the side panels, the views, the canvas toolbar, the terminal and the
  find bar: `snapshot` shows `combobox` with no name.
- Repro: `$C press Mod+,; $C snapshot --root 'css=[role=dialog]' | grep -E 'combobox( \(|$)'`.

### 21. View › Zoom In is forgotten at relaunch (low)
- Two Zoom Ins take the window to 120%; after `launch --restart` it is 100% again. Only the editor's text size is kept.
  VS Code keeps `window.zoomLevel`, Obsidian its zoom.
- Repro: `$C menu "View > Zoom In"; $C menu "View > Zoom In"; $C eval 'devicePixelRatio'` (2.4);
  `$C launch --restart --no-build --vault $A/vault; $C eval 'devicePixelRatio'` (2).

### 22. Each folder in the tree is two Tab stops (low; still broken in part: app 22)
- Each folder's "Expand …" chevron and its name are two buttons in the Tab order: Shift+Tab from the tree to the
  sidebar's search walks 13 stops for six closed folders, where VS Code's explorer is one stop moved by the arrows.
- Repro: `$C run focus-tree; for i in $(seq 1 10); do $C press Shift+Tab; focused; done`.

Checked and working: settings changed in Settings took effect at once and survived `launch --restart`; a vault's
settings file laid over the app's, its key written back to it, its ignored keys named, and a broken one reported and left
alone; a broken app file reported, defaults used and the file never overwritten (0e91143); Escape closing only the top
layer (the palette over Settings, the palette over the find bar, the notifications list, Settings over zen mode, a
shortcut being recorded); focus back after the palette, Go to file, Settings, Settings from its title bar button and the
notifications list; the clash note naming the other command; Tab and Escape while recording; plain-letter bindings
leaving typing alone; ⌘K ⌘S, ⌘K ⌘T and ⌘K ⌘Z, and every default window key tried from inside the editor; Shift+F10
menus with the arrows, Enter and Escape giving focus back; accessible names in the side panels, views, terminal and
find bar; a visible ring on Settings' Tab stops and the board list; toasts reached by Tab; the theme's name following
the theme in its command, menu item and button, and the menu's keys following rebinding; every default window key
pressed inside the editor reaching its command; the high-contrast themes at 10:1 or more for every text measured.
