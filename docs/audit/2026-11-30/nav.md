# Stone usability audit: tabs, split panes and navigation (compared with VS Code)

Setup. The fixture vault is `<audit>/nav-vault`: 13 notes in nested folders (`journal/2026`, `projects/alpha`, `projects/beta`, `reference`), with headings, wikilinks (including `[[Alpha Plan#Risks]]`), tags, and a 180-line `reference/Long Note.md`. The session folder is `<audit>/nav-session`.

Every repro below assumes this alias, which is the wrapper I used:

```
alias sc='STONE_CTL_DIR=<audit>/nav-session node scripts/stone-ctl.mjs'
sc launch --no-build --fresh --vault <audit>/nav-vault
```

Screenshots are in `<audit>/shots/nav-*.png`.

---

## Findings (most important first)

### Pressing Enter in the Mod+K palette creates a new note instead of opening the match or running the command
- Severity: high
- Stone: When the query is not empty, the first three palette rows always echo the query: `Create note "<q>"`, `Ask Claude to draw "<q>"` and `Animate "<q>" with Claude`. Their labels contain the query, so they match it, and the first one is preselected. Two cases were observed:
  - Typing `split` and pressing Enter created `split.md` at the vault root. "Split the editor" was the fourth row.
  - Typing `Glossary`, the name of an existing note, and pressing Enter created an empty duplicate `Glossary.md` at the root, next to `reference/Glossary.md`. It made no toast and gave no warning. Duplicate names make `[[Glossary]]` ambiguous.

  The title-bar button that opens this palette is labelled "Search or jump to… ⌘K", so it invites exactly this.
- VS Code: Enter runs the best-matching command or opens the best-matching file. Creating something is never the default action for a typed query.
- Repro: `sc press Mod+K; sc type 'split'; sc shot nav-15.png; sc press Enter; sc tree | grep split` shows `split.md`. Then `sc press Mod+K; sc type 'Glossary'; sc press Enter; sc tree | grep -i gloss` shows both `Glossary.md` and `reference/Glossary.md`.
- Screenshot: shots/nav-15-palette-split.png
- Source: src/renderer/src/commands.ts:189-190 (the label echoes the query, so it always matches); src/renderer/src/components/CommandPalette.tsx:90-94 (substring filter; commands are listed before notes)

### Mod+W closes the whole window, and the tab menu advertises Mod+W for "Close"
- Severity: high
- Stone: With 13 tabs in two panes, Mod+W closed the window and every tab in it. stone-ctl reported "target closed while handling command / No window is open". The tab context menu shows `Close ⌘W`, but that chord is bound to `close-window`. "Close this tab" has no shortcut and is hidden from the palette. It can only be reached through the tab's ×, the menu File › Close this tab, or a middle click. Tabs are not restored when the app is reopened (see the separate finding below), so one Mod+W loses the whole layout.
- VS Code: Mod+W closes the active editor, and closes the window only when no editors are open. Shift+Mod+W closes the window.
- Repro: `sc click 'css=[role=tab] >> text=Home' --right; sc snapshot | grep menuitem` shows `Close ⌘W`. Then `sc press Escape; sc press Mod+W; sc status` reports "No window is open".
- Screenshot: shots/nav-09-tabmenu.png
- Source: src/renderer/src/commands.ts:316-337 (`close-tab` has `defaultKeys: []` and `paletteHidden`; `close-window` has `['Mod+W']`); src/renderer/src/components/Panes.tsx:171 (`keys: 'Mod+W'` on the Close menu item)

### "Replace all" confirms a small count, then replaces every match
- Severity: high
- Stone: Searching `maybe` shows "4 matches in 1 note", although Long Note contains 160. The replace confirmation then says "Rewrites 4 matches in 1 note." Clicking "Replace them" made 160 replacements (toast: "160 replacements across 1 note."). There is no undo action and no way to preview the change.
- VS Code: The count shown is the real count (`160 results in 1 file`). Replace All asks "Replace 160 occurrences across 1 file?", and the change can be undone.
- Repro: `sc press Mod+Shift+F; sc type 'maybe'; sc text 'css=.searchview__meta'` shows "4 matches in 1 note". Then `sc click 'css=.searchview__flags >> text=Replace'; sc type perhaps --into 'css=.searchview__replace input'; sc click 'text=Replace all'; sc text 'css=.searchview__replace'` shows "Rewrites 4 matches". Then `sc click 'text=Replace them'` and `grep -c perhaps "nav-vault/reference/Long Note.md"` gives 160.
- Screenshot: shots/nav-17-replace-confirm.png
- Source: src/renderer/src/components/SearchView.tsx:92 and :173 (the count comes from the truncated match lists); src/main/vault/store.ts:583 (`.slice(0, 4)` per note), :565 (`.slice(0, 6)` with regex), :599 (at most 12 lines scanned)

### Closing a background tab to the left of the active one switches the active tab
- Severity: high
- Stone: The tabs are [Ideas, Home, Inbox] and Home is active. Closing Ideas with its × makes Inbox active instead of Home. The note you were reading is replaced under you.
- VS Code: Closing an inactive tab never changes the active editor.
- Repro: Open Ideas, Home and Inbox as kept tabs, then `sc click 'css=[role=tab] >> text=Home'; sc hover 'css=[role=tab] >> text=Ideas'; sc click 'label=Close Ideas'; sc state activeRelPath` gives `Inbox.md`.
- Source: src/renderer/src/store.ts:924-937. `closeTab` keeps the same index (`Math.min(pane.active, tabs.length - 1)`) after removing a tab before it.

### "Close others" and "Close to the right" leave the closed note as the active note
- Severity: high
- Stone: The tabs are [Ideas, Home, Alpha Meeting, Roadmap] and Alpha Meeting is active. Right-clicking Home and choosing "Close to the right" shows Home in the pane. But `activeRelPath` stays `projects/alpha/Alpha Meeting.md`, and the Outline panel lists Alpha Meeting's headings (Decisions, Action items) for a note that is no longer open. Save, export and the side panels all act on `activeRelPath`.
- VS Code: The panels and commands always follow the editor that is visible.
- Repro: `sc click 'css=.panes__pane:nth-child(1) [role=tab] >> text=Home' --right; sc click 'text=Close to the right'; sc state activeRelPath; sc click label=Outline; sc shot nav-11.png`
- Screenshot: shots/nav-10-closeright.png, shots/nav-11-stale-outline.png
- Source: src/renderer/src/store.ts:940-957. `closeOtherTabs` and `closeTabsToRight` only rewrite `panes`; they never update `activeRelPath` or call `hydrate`, as `focusTab` does.

### A newly opened note inherits the previous note's scroll position and opens past its title
- Severity: high
- Stone: Opening a note in a pane keeps the pane's old `scrollTop`, clamped to the new note's height. After scrolling Long Note to 1401px, opening Shortcuts lands at 173/172 (the bottom) and Alpha Plan at 301/301 (the bottom). The title, H1 and opening lines are off-screen while the caret sits on line 1, out of view. The same thing happens for notes opened from quick open, links, search and the sidebar.
- VS Code: A file that has not been opened before shows its top. A file opened before gets its own saved view back.
- Repro: `sc press Mod+P; sc type $'long note\n'; sc scroll 'css=.note__scroll' 1500; sc press Mod+P; sc type $'shortcuts\n'; sc eval '(()=>{const e=document.querySelector(".note__scroll");return e.scrollTop+"/"+(e.scrollHeight-e.clientHeight)})()'` gives `173/172`.
- Screenshot: shots/nav-08-scrolled-open.png (Alpha Meeting opened with its title scrolled away), shots/nav-12-overflow.png
- Source: src/renderer/src/components/Panes.tsx:460. `<NoteView relPath=… />` has no `key`, so the same `.note__scroll` element is reused for each note, and nothing resets or restores its scroll.

### No keyboard way to switch tabs or panes, close a tab, or reopen a closed tab
- Severity: medium
- Stone: None of these did anything: Ctrl+Tab, Ctrl+Shift+Tab, Mod+Alt+ArrowLeft/Right, Ctrl+PageUp/PageDown, Ctrl+1/2, Mod+Shift+T. Mod+1…4 are taken by "Go to notes/views/canvas/documents". No command focuses another pane, closes a tab, or reopens a closed one. Arrow keys move between tabs only once a tab button already has focus.
- VS Code: Ctrl+Tab switches to the most recent editor. Mod+Alt+Arrows move to the next or previous tab. Ctrl+1…9 select a tab and Mod+1/2/3 focus an editor group. Mod+W closes a tab and Mod+Shift+T reopens it.
- Repro: Open several tabs in two panes, then `for k in Ctrl+Tab Ctrl+Shift+Tab Mod+Alt+ArrowLeft Mod+Alt+ArrowRight Ctrl+PageUp Ctrl+PageDown Ctrl+1 Mod+Shift+T; do sc press $k; sc state activePane activeRelPath; done`. Nothing changes. `sc commands` shows no next-tab, focus-pane or reopen command.
- Source: src/renderer/src/commands.ts (no such commands; Mod+1 at :118 is a view switch)

### Opening a note from quick open (Mod+P) leaves keyboard focus nowhere
- Severity: medium
- Stone: After Mod+P → `inbox` → Enter, `document.activeElement` is BODY. Typing `zz` does nothing, and the note stays unchanged and not dirty. Pressing Escape from the picker correctly returns focus to the editor.
- VS Code: Opening a file from Quick Open puts the cursor in the editor, ready to type.
- Repro: `sc press Mod+P; sc type $'inbox\n'; sc eval 'document.activeElement.tagName'` gives BODY. Then `sc type zz; sc doc` shows nothing was typed.
- Source: src/renderer/src/components/QuickOpen.tsx:63-69 (`send` opens the note but never focuses its editor)

### Tabs that overflow the strip are hidden, and a mouse wheel cannot reach them
- Severity: medium
- Stone: With 13 tabs, only about 3 fit in a pane. There is no scrollbar, no fade or chevron, and no "open editors" list. A vertical mouse wheel over the strip does not scroll it; only a horizontal trackpad gesture does. The "+" button scrolls away with the tabs. Mod+P does not list or prefer open tabs.
- VS Code: The tab bar shows a scrollbar on hover and scrolls with a vertical wheel. "Show Opened Editors" lists them all, and tabs can be set to wrap.
- Repro: Open 12 notes with `sc press Mod+P; sc type '<name>'; sc press Mod+Enter`. Then `sc scroll 'css=.panes__pane:nth-child(1) .tabstrip__tabs' -300` leaves scrollLeft unchanged, and `sc scroll … 0 --dx -300` scrolls it.
- Screenshot: shots/nav-12-overflow.png
- Source: src/renderer/src/components/Panes.tsx:145-150 (the comment notes that the strip "shows no scrollbar")

### Mod+Shift+P exports a PDF
- Severity: medium
- Stone: Mod+Shift+P opens the "Export" save dialog for a PDF. A VS Code user reaching for the command palette gets a file dialog.
- VS Code: Mod+Shift+P opens the command palette.
- Repro: `sc press Mod+Shift+P; sc dialogs` shows `showSaveDialog: Export`.
- Source: src/renderer/src/commands.ts:413

### The command palette lists 5 commands, filters by substring, and hides core commands
- Severity: medium
- Stone:
  - With an empty query, it shows only 5 of about 35 commands (Go to a file, Search, Go to notes/views/canvas). You cannot browse the full list.
  - Filtering is a plain substring match: `tog side` finds nothing, and `split` puts "Split the editor" fourth, under the three query-echo rows.
  - Back, Forward, Close this tab and Save are `paletteHidden`, so `close` and `back` find no command.
  - Nothing remembers recently used commands.
  - "Recent notes" is ordered by modification time, not by when notes were opened.

  Shown keybindings work well (see the list below).
- VS Code: Mod+Shift+P lists every command, with recently used ones first. It uses fuzzy word matching, and every command, including Close Editor and Go Back, is listed.
- Repro: `sc press Mod+K; sc snapshot` shows 5 commands. For each of `close`, `tog side`, `back` and `split`, run `sc press Mod+A; sc type '<q>'` and read `.palette__row`.
- Screenshot: shots/nav-14-palette.png, shots/nav-15-palette-split.png
- Source: src/renderer/src/components/CommandPalette.tsx:90-94 and :98; src/renderer/src/commands.ts (`paletteHidden` on `back`, `forward`, `save`, `close-tab`)

### Vault search truncates results silently and highlights only the first match on a line
- Severity: medium
- Stone:
  - At most 4 matching lines are shown per note (6 with regex); Long Note shows 4 of its 160, and the header count says "4".
  - At most 40 notes are returned.
  - The line `Ship the search feature. The search must be fast.` highlights only the first "search".
  - Plain queries go through MiniSearch ranking rather than literal matching.
  - Includes are possible through `path:`, `tag:` and `file:` operators, but nothing excludes paths.
  - The search replaces the whole window, sidebar included, and Escape does not leave it. Running Back (Mod+[) inside it silently changed the active note behind the view.
- VS Code: Every match is shown and counted, with every occurrence highlighted. "Files to include" and "files to exclude" fields are available. Search sits in the sidebar next to the editor.
- Repro: `sc press Mod+Shift+F; sc type 'search'; sc snapshot | grep -E 'Long Note|Roadmap'` shows Long Note with 4 lines and Roadmap with 1. `sc press Escape; sc state view` still gives `search`.
- Screenshot: shots/nav-16-search.png
- Source: src/main/vault/store.ts:537, :565, :583, :596-610 (`matchesIn` records only the first `exec` per line); src/renderer/src/components/SearchView.tsx

### Quick open "in a split" (Shift+Enter) also copies the current tab into the new pane
- Severity: medium
- Stone: With Glossary active, Mod+P → `bspec` → Shift+Enter makes a new pane with two tabs, [Glossary, Beta Spec]. At the 3-pane maximum, Shift+Enter quietly opens the note in the current pane instead.
- VS Code: "Open to the Side" puts only the chosen file in the side group.
- Repro: `sc press Mod+P; sc type $'glos\n'; sc press Mod+P; sc type bspec; sc press Shift+Enter; sc state panes` shows pane 2 with tabs `[reference/Glossary.md, projects/beta/Beta Spec.md]`.
- Screenshot: shots/nav-07-split.png
- Source: src/renderer/src/components/QuickOpen.tsx:67 (`splitPane()` first); src/renderer/src/store.ts:1026 (a split clones the active tab)

### Quick open: space-separated words, symbol prefixes, recent ordering and go-to-line are missing
- Severity: medium
- Stone:
  - `beta spec` and `bspec` work, but `proj beta` gives "Nothing matches", because a space is treated as a literal character.
  - `@`, `:5` and `#search` all give "Nothing matches"; there is no go-to-heading, go-to-line or tag mode.
  - Ctrl+G does nothing, and no command goes to a line.
  - The empty list is ordered by file mtime, not by recently opened notes, and the current note is not excluded.
  - When a match comes from the path, nothing is highlighted.
- VS Code: Space-separated words are matched separately. `@` jumps to a symbol (heading) and `:` to a line, and Ctrl+G goes to a line. Recently opened files come first.
- Repro: `sc press Mod+P; sc type 'proj beta'; sc text 'css=.palette__list'`. Then `sc press Mod+A; sc type '@'` and `sc press Mod+A; sc type ':5'` each give "Nothing matches". `sc press Escape; sc press Ctrl+G` gives no dialog.
- Screenshot: shots/nav-06-qo-path.png, shots/nav-05-quickopen.png
- Source: src/renderer/src/lib/fuzzy.ts:19-48 (one subsequence over the whole query); src/renderer/src/components/QuickOpen.tsx:93 and :108 (mtime ordering)

### Back and Forward skip jumps within a note
- Severity: medium
- Stone: In Long Note, clicking Outline › Section 18 and then Section 3 moves the caret to line 173 and then line 23. Mod+[ then leaves the note entirely (Long Note → Ideas) instead of returning to Section 18. Jumps from search hits work the same way. History is a per-tab list of notes.
- VS Code: Go Back (Ctrl+- on macOS) returns to the previous cursor location, within a file or across files.
- Repro: Open Long Note through a link or after another note in the same tab, then `sc click label=Outline; sc click 'text=Section 18'; sc click 'text=Section 3'; sc press 'Mod+['; sc state activeRelPath` gives the previous note.
- Screenshot: shots/nav-19-outline-jump.png
- Source: src/renderer/src/store.ts (tab `history` holds paths only)

### Mod+click on a wikilink still navigates the current tab; links have no "open to the side"
- Severity: medium
- Stone: Mod+click on `[[Roadmap]]` in Home replaced Home in the same tab. No modifier opens a link in a new tab or in a split. The sidebar menu does offer "Open in a new tab" and "Open in a split".
- VS Code: Mod+click follows a link in the editor, and Mod+Alt+click (or "Open to the Side") puts it in another group.
- Repro: `sc press Mod+P; sc type $'home\n'; sc click 'css=.cm-content >> text=Roadmap' --mods Mod; sc state panes` shows the tab replaced, with no new tab.
- Source: src/renderer/src/store.ts:836-840 (`openTarget` always uses `inPlace: true`); src/renderer/src/components/NoteView.tsx:389

### Open tabs and splits are not restored when the app is reopened
- Severity: medium
- Stone: After a session with 2 panes and 17 tabs, quitting and running `launch` again on the same vault opened one empty pane ("Nothing open").
- VS Code: Reopening a folder brings back its editor groups, tabs, and each one's scroll and cursor.
- Repro: Open tabs and a split, then `sc quit; sc launch --no-build --vault …/nav-vault; sc state panes` shows a single pane with `tabs: []`.
- Source: src/main/index.ts:375 ("Every window starts blank…"). Nothing in src persists `panes`.

### You cannot tell which pane is active
- Severity: low
- Stone: The active and inactive panes look the same: the same tab highlight and no accent or dimming. Only `state activePane` tells them apart. Quick open, Mod+Shift+E and the side panels all act on the active pane, so this matters.
- VS Code: The inactive group's active tab is dimmed, and the focused group has a highlighted tab border.
- Repro: `sc press Mod+Shift+E; sc shot --target css=.panes nav-22.png; sc click 'css=.panes__pane:nth-child(1) .note__scroll'; sc shot --target css=.panes nav-23.png`, then compare the two.
- Screenshot: shots/nav-22-active-right.png, shots/nav-23-active-left.png
- Source: No CSS rule uses `.tabstrip[data-active]` or `.panes__pane[data-active]`, even though Panes.tsx sets both attributes.

### Tabs for notes with the same name look identical
- Severity: low
- Stone: `Glossary.md` and `reference/Glossary.md` open as two tabs, both labelled "Glossary". There is no folder suffix and no tooltip with the path.
- VS Code: It adds the parent folder ("Glossary — reference"), and hovering a tab shows the full path.
- Repro: `sc press Mod+P; sc type glossary; sc press Mod+Enter; sc press Mod+P; sc type glossary; sc press ArrowDown; sc press Mod+Enter`
- Screenshot: shots/nav-24-same-name-tabs.png
- Source: src/renderer/src/components/Panes.tsx:34-37 (`basename`)

### The backlinks panel shows the top of each note, and clicking an entry opens that note at line 1
- Severity: low
- Stone: The Links panel for Roadmap lists Alpha Plan with "Alpha Plan Goals The alpha goal is speed…", which is the note's opening text, not the `See [[Roadmap]]` line. Clicking the entry opens Alpha Plan at line 1, not line 12.
- VS Code: References show the line containing the reference, and clicking one goes to that line.
- Repro: Open Roadmap, then `sc click label=Links; sc snapshot | grep 'Alpha Plan Alpha'; sc click <that ref>; sc doc` shows `selection.line: 1`.
- Screenshot: shots/nav-20-backlinks.png

### At the 3-pane maximum, splitting does nothing and says nothing
- Severity: low
- Stone: With 3 panes, Mod+Shift+E does nothing, the split button disappears from the tab strips, and quick open's Shift+Enter falls back to the current pane. No toast explains why.
- VS Code: There is no fixed limit on groups.
- Repro: Make 3 panes, then `sc press Mod+Shift+E; sc state panes`, which still shows 3.
- Source: src/renderer/src/store.ts:470 (`MAX_PANES = 3`) and :1023

### In narrow panes the header text overlaps and titles are clipped
- Severity: low
- Stone: With 3 panes and the side panel open, the breadcrumb runs into the status ("202.Saved", "Glo..Saved", "Bet.Saved"). The page titles are clipped mid-word ("Glossai", "Beta Sp") instead of wrapping. With 2 panes, "Vault root" wraps onto two lines.
- VS Code: Breadcrumbs truncate cleanly and nothing overlaps.
- Repro: Drag a tab to the right edge of the right pane to make 3 panes, then `sc click label=Outline; sc shot nav-13.png`.
- Screenshot: shots/nav-13-three-panes.png

### A link-preview card got stuck at the top-left over the tabs (seen once)
- Severity: low
- Stone: After clicking a `[[Home]]` link with stone-ctl (which moves the pointer onto the link and clicks at once), a preview card for "Home" appeared at (0,0). It covered the sidebar and tab strip, stayed on top of the Mod+P dialog, and stayed after further actions. I could not reproduce it on later tries.
- VS Code: Hover cards close when the content under them changes.
- Repro (intermittent): `sc click 'css=.cm-content >> has=Improve tabs and panes'` (the click lands on the Home link) `; sc shot x.png`
- Screenshot: shots/nav-04.png, shots/nav-05-quickopen.png
- Source: src/renderer/src/editor/live-preview.ts:1866-1884. The 320 ms hover timer is never cleared on click or navigation; when it fires on a link that has been removed from the page, `getBoundingClientRect()` returns 0,0. src/renderer/src/components/SidePanels.tsx:823-866 closes the card only on its own `mouseleave`.

### Smaller rough edges
- Severity: low
- Stone:
  - (a) Clicking a search hit puts the caret at the start of the line without selecting the match.
  - (b) Double-clicking in the sidebar leaves focus in the tree, not the editor.
  - (c) Closing the active tab activates its right-hand neighbour, not the most recently used tab.
  - (d) The tab element (`role="tab"`) has no accessible name; the name is on an inner button.
  - (e) In a list item, Mod+[ and Mod+] indent and outdent instead of Back and Forward, so the shortcut means different things depending on the line.
- VS Code: (a) it selects the match; (b) double-click focuses the editor; (c) it activates the most recently used editor; (d) tabs are named; (e) Back and Forward use separate keys (Ctrl+- and Ctrl+Shift+-).
- Repro:
  - (a) `sc press Mod+Shift+F; sc type 'section 15'; sc click <hit>; sc doc` shows `from == to`.
  - (b) `sc click 'css=[role=tree] >> text=Inbox' --double; sc eval 'document.activeElement.className'` gives `treerow`.
  - (d) `sc snapshot` shows `tab (draggable)` with no name.

---

## Works as well as VS Code
- Preview tabs. A single click in the sidebar, or opening from quick open, gives an italic preview tab that the next preview replaces. Double-clicking in the sidebar or on the tab keeps it, and editing it also keeps it.
- A dirty tab shows a dot before its name.
- Dragging a tab within its strip reorders it, and dragging it to a pane's edge makes a new split. The drag preserves the tab's history.
- The tab context menu has Keep open, Close others, Close to the right, Open in a new split, Copy path and Reveal. Middle-click closes a tab (per the source at Panes.tsx:279; stone-ctl cannot middle-click).
- Each pane has buttons to split and to close it, and closing a pane works.
- Quick open does fuzzy matching on name and path, shows the folder under each name, and supports Enter, Mod+Enter (new tab) and Shift+Enter (split), with the footer listing these keys. Escape returns focus to the editor.
- The palette shows each command's current shortcut, and the shortcuts can be rebound in Settings.
- Vault search groups results by note with a per-note count and line numbers. Its case, whole-word and regex toggles work, and the query is kept when you leave and come back. Clicking a hit opens the note at the right line, with the editor focused.
- Clicking an Outline entry jumps to the heading and centres it.
- `[[Alpha Plan#Risks]]` opens Alpha Plan at its `## Risks` line.
- Mod+[ and Mod+] go back and forward through a tab's link history. Wikilinks are followed with a single click.
- The sidebar context menu offers "Open in a new tab" and "Open in a split".

---

## stone-ctl problems (the tool, not Stone)
1. `type` help says `\n presses Enter`, but the two characters backslash and `n` are typed literally (the quick-open box read `glos\nbspec`). Only a real newline (`$'text\n'`) presses Enter. src/main/control/keys.ts:222 checks only `char === '\n'`.
2. `menu` lists items with the mnemonic marker (`&File > Close this tab`). `menu "File > Close this tab"` fails with "No menu item"; you have to type the `&`.
3. `click TARGET` clicks the centre of the target's bounding box. A wikilink that wraps onto two lines has its centre in empty space, so the click placed the caret instead of following the link. Clicking a coordinate inside the text worked.
4. If the app is still running but has no window (after Mod+W), `launch --restart` waits 60 s and fails. It leaves a main process that never becomes ready and holds the session's `user-data/SingletonLock`. After that, `status` says "Stone is not running", and every `launch` (with or without `--restart`) ends with "Stone exited while starting" or "did not become ready", with an empty log. I had to kill the orphan by the pid in the SingletonLock and launch with `--fresh`. Running `quit` while the app has no window does work.
5. Middle-click cannot be sent (`click` has only `--right`), so middle-click-to-close could not be tested.
6. `drag e55 e50` with snapshot refs for tabs printed `{"html": false}` and did not reorder anything (it did change the active pane); the same drag by coordinates worked. The snapshot also marks tabs as on-screen when they are scrolled out of the tab strip and hidden under the sidebar, because it checks only the window bounds.

## Process note
Other auditors wrote a shared `<audit>/sc` wrapper with the same filename as mine, which overwrote it. For about four commands, my calls (`click e30 --double`, `click e25`, `state`, `shot nav-02.png`) went to the **files-session** instance instead of mine. After that I used a wrapper inside my session folder (`nav-session/nsc`). The files auditor may have seen two unexplained clicks around that time.
