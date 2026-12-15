# Stone usability audit: tabs, splits, windows and navigation (vs VS Code and Obsidian)

Audited 2026-12-14 against the working tree (86907b3, the existing build, `--no-build`), headless through `stone-ctl`.
The first audit of this area is `docs/audit/2026-11-30/nav.md`; nothing below repeats one of its findings unless it is
still broken, and then it says so.

Fixture vault `<audit>/vault`, made by `<audit>/make-vault.py`: `Home.md` (links to `[[Long A]]`, `[[Long B#Section
10]]`, both Plans, `[[Short]]`, `[[spec.pdf]]`, `[[pic.png]]`, `[[Main.canvas]]`), `Short.md` (`See [[Home]]`),
`Notes/Long A.md` and `Notes/Long B.md` (20 sections of 7 paragraphs, about 12,000 px tall), `Projects/Alpha/Plan.md`
and `Projects/Beta/Plan.md` (same name), `Projects/Alpha/Meeting.md` (links to `[[Projects/Alpha/Plan]]`),
`Journal/2026-12-14.md`, `Many/Note 01.md` … `Note 20.md`, `Code/tool.py` (203 lines), `Docs/spec.pdf` (5 pages),
`Docs/pic.png`, `Boards/Main.canvas`. A library folder `<audit>/library` holds a copy of `spec.pdf` (library PDFs are
the ones that open in a tab; a vault PDF opens in the system's app, decision 369).

```
cd /Users/rubenhayrapetyan/Downloads/Code/stone
A=<audit>; export STONE_CTL_DIR=$A/session
C="node scripts/stone-ctl.mjs"
python3 -I $A/make-vault.py $A/vault
mkdir -p $A/library; cp $A/vault/Docs/spec.pdf $A/library/
$C launch --fresh --no-build --vault $A/vault \
  --settings '{"libraryFolders":[{"id":"lib1","path":"'$A'/library","label":"library","mode":"index"}]}'
# Each split's page scroll and how many editor lines are drawn in view; and which split holds the keyboard.
vis()   { $C eval '[...document.querySelectorAll(".panes__pane")].map(p=>{const s=p.querySelector(".note__scroll"); if(!s) return "-"; const r=s.getBoundingClientRect(); return p.dataset.paneIndex+": scroll "+Math.round(s.scrollTop)+", lines in view "+[...p.querySelectorAll(".cm-line")].filter(l=>{const b=l.getBoundingClientRect(); return b.bottom>r.top+60&&b.top<r.bottom}).length}).join(" | ")'; }
kbd()   { $C eval '(document.activeElement.closest(".panes__pane")?.dataset.paneIndex ?? "none")+" "+document.activeElement.tagName+" "+document.activeElement.className'; }
```
A confirmation dialog is answered with `$C dialogs --answer 0` before the action. `stone-ctl` drives the newest window:
after `run new-window` every command goes to the new one until it closes.

Counts: 1 high, 10 medium, 8 low.

---

### 1. A code or text file open in two splits loses the typing of one split when the other is typed in straight after
- Severity: high
- Stone: `tool.py` open in both splits. Type ` # left-split` at the end of line 23 in the left split, press ⌘⌥2 and type
  `# right-split ` at once: 2 s later the file holds only `# right-split`, and both splits show the file without
  ` # left-split`. No conflict notice, no toast; ⌘Z in the left split no longer has it. Waiting a second between the
  two does not lose it. Notes are not affected (their two splits share one document and stay in step, ⌘Z included).
- Expected: VS Code keeps one model per file, so two editors of it can't overwrite each other; decision 464 keeps a
  copy and says so when a write would replace something it did not read. Here nothing is kept.
- Repro:
  ```
  $C press Mod+P; $C type tool; $C press Enter; $C run split
  $C press Mod+Alt+1; $C click 'css=.panes__pane[data-pane-index="0"] .cm-content >> has=x20 = 20'; $C press End
  $C type ' # left-split'; $C press Mod+Alt+2; $C type '# right-split '
  node -e "setTimeout(()=>{},2000)"; grep -c left-split $A/vault/Code/tool.py; grep -c right-split $A/vault/Code/tool.py   # 0, 1
  ```
- Source: `text-file-saves.ts` holds one pending write per path (`PendingWrites`, 500 ms); `TextFilePane.tsx:86`
  `textFileSaves.hold(absPath, update.state.doc)` from each split's own `EditorView`, so the second split's document,
  which never had the first split's typing, replaces it before it is written. The other split only learns of a change
  from disk, after the write.

### 2. A second window on the same vault replaces the first window's saved tabs and splits
- Severity: medium
- Stone: window 1 has two splits and four tabs. File › New window, open the same vault from "Open a recent vault", open
  `Home`: `layouts.json` now holds window 2's one tab for the vault. Close window 2 (⌘⇧W), quit, launch again: one
  split with `Home`; window 1's splits and tabs are gone. Window 1 writes its layout only when it changes, so its last
  word is overwritten by any window that touches the same vault after it.
- Expected: decision 49, tabs and splits come back when a vault opens again; VS Code brings back each window's
  editors (and focuses the open window rather than opening a folder twice). At the least the window closed last should
  not erase the one still open.
- Repro:
  ```
  $C call openNote '"Notes/Long A.md"'; $C run split; $C call openNote '"Many/Note 01.md"' '{"newTab":true}'
  $C run new-window; $C snapshot | grep 'button "vault'          # click that ref
  $C call openNote '"Home.md"'
  python3 -c "import json;d=json.load(open('$A/session/user-data/layouts.json'));print([[t['relPath'] for t in p['tabs']] for v in d.values() for p in v['panes']])"   # [['Home.md']]
  $C press Mod+Shift+W; $C quit; $C launch --no-build --vault $A/vault; $C state panes    # one pane, Home.md
  ```
- Source: `main/layouts.ts` keys the layout by vault path alone; every window writes it.

### 3. Back or Forward onto a note moved to the trash shows a blank split
- Severity: medium
- Stone: in a tab that went `Short` → `Home` by a link, trash `Short`, then Back (⌃-): the tab reads "Short" and the
  split below it is empty. No header, no Back or Forward buttons, no breadcrumb, no message; the keyboard is on the
  tab's label. Only Forward by key (⌃⇧-) leaves it. A note deleted outside Stone instead shows "Deleted on disk"
  (decision 61).
- Expected: VS Code skips or says a file in history is gone; Stone's ⌘⇧T already skips a trashed note's closed tab.
  Back should skip it, or show the deleted note's header with a way to restore it.
- Repro:
  ```
  $C call openNote '"Short.md"'; $C click 'css=.cm-content >> text=Home'      # the tab's history: Short, Home
  $C dialogs --answer 0; $C call deleteNote '"Short.md"'
  $C press Ctrl+-; $C state activeRelPath; $C doc         # Short.md, content null
  $C eval 'document.querySelector(".panes__pane").innerText'   # only the tab names
  ```
- Source: `store.ts` `stepHistory` moves to the entry without checking the note still exists.

### 4. Split the editor makes the new split active but leaves the keyboard in the old one
- Severity: medium
- Stone: with the caret in `Long A`, "Split the editor" from the palette (or `run split`): `activePane` is 1, the new
  split is marked active, but the caret is still in split 0, so typing lands there; ⌘W then closes the new split's tab,
  not the one typed in. The split button on the tab strip leaves the keyboard on the button itself, so typing goes
  nowhere. (⌘⇧E types maths inside a note, decision 52, so the palette and the button are the ways to split from one.)
- Expected: VS Code moves the cursor into the new group after a split; Stone's own Shift+Enter in quick open does.
- Repro:
  ```
  $C call openNote '"Notes/Long A.md"'; $C click 'css=.cm-content >> has=The opening line'
  $C press Mod+K; $C type 'split the editor'; $C press Enter
  $C state activePane; kbd                       # 1; "0 DIV cm-content …"
  $C type X; $C press Mod+W; $C state panes      # the X went into split 0, and split 1 is gone
  $C click 'css=.panes__pane[data-pane-index="0"] >> label=Split the editor'; kbd    # "0 BUTTON … Split the editor"
  ```
- Source: `store.ts:1268` `splitPane` changes `activePane` and never focuses the new split's editor
  (`lib/pane-focus.ts` `focusPaneEditor` is used by Ctrl+Tab and Ctrl+1…9 only).

### 5. After ⌘⌥← or →, ⌘W, ⌘⇧T, a click on a tab or a tab dragged to another split, the keyboard is nowhere
- Severity: medium
- Stone: tabs Note 08 … Note 11, the caret in Note 11. ⌘⌥← shows Note 10 with the focus on `<body>`; `zz` typed then
  is lost. The same after ⌘W (the neighbour comes to front, focus on `<body>`), after ⌘⇧T, and after a tab dragged into
  the other split. A click on a tab leaves the focus on the tab's label button, where typing does nothing. Ctrl+Tab and
  Ctrl+1…9 do put the caret in the note (decisions 25, 27), so the keys disagree.
- Expected: in VS Code and Obsidian every way of bringing an editor to front puts the cursor in it.
- Repro:
  ```
  for n in 08 09 10 11; do $C call openNote "\"Many/Note $n.md\"" '{"newTab":true}'; done
  $C click 'css=.cm-content >> has=Body of note 11'
  $C press Mod+Alt+ArrowLeft; kbd; $C type zz; grep -l zz $A/vault/Many/*.md      # "none BODY"; nothing
  $C press Mod+W; kbd; $C press Mod+Shift+T; kbd                                  # "none BODY" both times
  $C click 'css=[role=tab] >> text=Note 08'; kbd                                  # "0 BUTTON tab__label truncate"
  ```
- Source: `next-tab`, `previous-tab`, `close-tab` and `reopen-closed-tab` change the store only; none calls
  `focusPaneEditor`.

### 6. Clicking a folder in the breadcrumb writes a note into it
- Severity: medium
- Stone: on `Many/Note 20`, the breadcrumb's "Many" (tip: "Open the folder note for Many") creates `Many/Many.md`
  holding `# Many`, with no question and no toast, and opens it. A vault shows a new note in each folder whose crumb was
  clicked to see where a note is.
- Expected: decision 18, "a folder's name expands it; nothing is written unasked", made folder notes something asked
  for through the folder's menu. VS Code's breadcrumb folder opens a list of that folder's files; Obsidian's reveals the
  folder in the file tree.
- Repro:
  ```
  $C call openNote '"Many/Note 20.md"'; $C click 'css=.note__crumb-link'
  $C state activeRelPath; cat $A/vault/Many/Many.md      # Many/Many.md; "# Many"
  ```
- Source: `NoteView.tsx:612` `FolderCrumb` calls `openFolderNote`, which asks main to make the note when there is none
  (`store.ts:1523`).

### 7. A PDF tab forgets its page and zoom when another tab is shown
- Severity: medium
- Stone: open the library's `spec` from Go to file, go to page 3 at 150 %, click the `Roadmap` tab, then back on
  `spec`: page 1 at 100 %. A long paper being read beside notes starts over each time the note tab is looked at.
- Expected: decision 611, a tab still open comes back where it was; Obsidian's and VS Code's PDF tabs keep their page
  and zoom while open.
- Repro:
  ```
  $C call openNote '"Home.md"' '{"newTab":true}'; $C press Mod+P; $C type spec; $C press Mod+Enter
  $C click 'label=Page 3'; $C click 'text=150 %'
  $C eval 'document.querySelector("[aria-label=\"Page number\"]").value'      # 3
  $C click 'css=[role=tab] >> text=Home'; $C click 'css=[role=tab] >> text=spec'
  $C eval 'document.querySelector("[aria-label=\"Page number\"]").value'      # 1; "100 %" selected again
  ```
- Source: `PdfViewer.tsx:110-111` keeps `page` and `zoom` in component state, lost when the pane shows another tab.

### 8. A new split of a note opens at the note's last remembered place, not where the split it came from is, and is blank when that place is down the page
- Severity: medium
- Stone: `Long B` left scrolled to 5,190 px (switched away and back), then Split the editor: the new split is at
  5,190 px with no line of the note drawn; it stays blank until scrolled. Scroll the first split up to 2,394 px, close
  the new split, split again: the new one opens at the top. Earlier, `Long A` at its top split into a copy at line 155,
  where the note had been read before it was closed. The new split never matches the one it was split from.
- Expected: VS Code's Split Editor opens the copy at the same scroll and cursor as the original, drawn.
- Repro:
  ```
  $C call openNote '"Notes/Long B.md"' '{"newTab":true}'; $C call openNote '"Many/Note 02.md"' '{"newTab":true}'
  $C click 'css=[role=tab] >> text=Long B'; $C scroll 'css=.note__scroll' 5000
  $C click 'css=[role=tab] >> text=Note 02'; $C click 'css=[role=tab] >> text=Long B'
  $C run split; node -e "setTimeout(()=>{},1500)"; vis     # 0: scroll 5190, lines 16 | 1: scroll 5190, lines in view 0
  $C scroll 'css=.panes__pane[data-pane-index="0"] .note__scroll' -3000
  $C click 'css=.panes__pane[data-pane-index="1"] >> label=Close this pane'; $C run split; vis   # 0: 2394 | 1: scroll 0
  ```

### 9. With one note in two splits, a split jumps to the note's top when focused by key or when its tab is shown again
- Severity: medium
- Stone: `Long B` in both splits, the left scrolled to 3,234 px. ⌘⌥2 then ⌘⌥1: the left split is at the top. The same
  when the left split shows another tab and comes back to `Long B` (8,888 px → 0, the caret left at line 236 out of
  sight), and when `Long B` is opened from the tree into the other split and this one is focused again. Clicking into
  the split does not move it. With the note in one split only, all of these come back where they were.
- Expected: decision 611, a tab still open comes back where it was, and Back and Forward too; VS Code keeps each
  editor's view per group.
- Repro:
  ```
  $C call openNote '"Notes/Long B.md"'; $C run split
  $C scroll 'css=.panes__pane[data-pane-index="0"] .note__scroll' 3000; vis   # 0: scroll 3234
  $C press Mod+Alt+2; $C press Mod+Alt+1; vis                                # 0: scroll 0
  ```
- Source: the editor keeps one remembered state per note (decision 169), not per split; the split shown again takes
  what the other split, or a fresh open (decision 611's `freshOpen`), left there.

### 10. A board can't be opened in a tab or a split, and Back can't return from one
- Severity: medium
- Stone: clicking `[[Main.canvas]]` in `Home` turns the whole window into the canvas view; ⌃- and ⌘[ do nothing there,
  and the note comes back only through ⌘1. In Go to file, `main` with ⇧↵ (the footer's "in a split") or ⌘↵ ("new
  tab") does the same as ↵: no split, no tab, the window switches view.
- Expected: Obsidian opens a board in the tab, or in a new tab or split with the same modifiers as a note, and Back
  returns to the note; decision 485 made a link open the board, and decision 66 records jumps for Back.
- Repro:
  ```
  $C call openNote '"Home.md"'; $C click 'css=.cm-content >> text=Main.canvas'; $C state view   # canvas
  $C press Ctrl+-; $C state view                                                              # canvas
  $C run view-notes; $C press Mod+P; $C type main; $C press Shift+Enter; $C state view panes    # canvas, one pane
  ```
- Source: `QuickOpen.tsx:231-244`, a board row's `open` ignores the mode (⌘↵ by code); `open-board.ts` switches the
  view and records nothing in the tab's history.

### 11. A note renamed in one window reads "Deleted on disk" in the other, and "Save again" makes a second copy
- Severity: medium
- Stone: window 1 has `Roadmap X` open. In window 2 on the same vault, rename it to `Roadmap Y` (links are updated).
  Window 1's tab is struck through, "Something outside Stone deleted this note". Its "Save again" writes
  `Roadmap X.md` back beside `Roadmap Y.md`: two copies, the links pointing at Y.
- Expected: Stone's own rename should follow in every window, as tabs follow a rename in the same window (decision 14);
  VS Code and Obsidian, one app over many windows, retarget the other window's editors.
- Repro:
  ```
  $C call openNote '"Projects/Alpha/Plan.md"'
  $C run new-window; $C snapshot | grep 'button "vault'      # click that ref
  $C call renameNote '"Projects/Alpha/Plan.md"' '"Plan Y"'; $C press Mod+Shift+W     # back in window 1
  $C snapshot | grep -i 'deleted on disk'; $C click 'text=Save again'; ls $A/vault/Projects/Alpha   # Plan.md and Plan Y.md
  ```

### 12. "Open in a new split" moves the tab, and puts it at the far right (low)
- The tab menu's "Open in a new split" takes the tab out of its split (closing the split if it was alone) and makes a
  new split after the last one, not beside its own: from the left of three splits it lands at the right edge. VS Code's
  "Split Right" keeps the editor and opens a copy beside its group, as Stone's own split button does.
- Repro: three splits; right-click a tab of split 0 → "Open in a new split"; `$C state panes` shows it gone from
  split 0 and alone in split 2.
- Source: `Panes.tsx:214-218`, `tabToNewPane({ pane: paneIndex, tabId }, panes.length)`.

### 13. Tabs closed together come back out of order (low)
- Tabs Note 01 … Note 05, "Close to the right" on Note 02, then ⌘⇧T three times: Note 03, Note 05, Note 04. Each goes
  back to its old index in a strip that is still short, so the order is lost. VS Code restores them as they stood.
- Repro: `for n in 01 02 03 04 05; do $C call openNote "\"Many/Note $n.md\"" '{"newTab":true}'; done;
  $C click 'css=[role=tab] >> text=Note 02' --right; $C click 'text=Close to the right'; $C press Mod+Shift+T --repeat 3;
  $C state panes`.

### 14. Every window is titled "Stone", and a new window opens exactly over the last one (low)
- `document.title` is "Stone" whatever the vault or note, so two windows read the same in the Window menu, Mission
  Control and ⌘\`. VS Code and Obsidian title a window "note — vault". (code) Every window is made from the one
  `window-state.json`, so File › New window opens at the same place and size, hiding the first; full screen is not
  remembered (only `maximized`).
- Repro: `$C eval 'document.title'` → "Stone" in any window. Source: `renderer/index.html:24`; `main/index.ts:153-170`.

### 15. A PDF's "Split" button opens a second copy of the PDF (low)
- Its tip says "Open beside this, to write about it", and it splits the editor, so the new split shows the same PDF
  at page 1; nothing to write in. Obsidian's and Stone's own wording suggest a note beside.
- Repro: open `spec` from Go to file; `$C click 'label=Open beside this, to write about it'; $C state panes`.
- Source: `DocumentPane.tsx:124-131` calls `splitPane()`.

### 16. Go to file finds no picture or PDF of the vault (low)
- Its field reads "Go to a note or document…", but `spec` and `pic` find nothing; `Docs/spec.pdf` and `Docs/pic.png`
  open only by a link or a canvas card, and the tree lists neither. VS Code's quick open and Obsidian's switcher list
  them.
- Repro: `$C press Mod+P; $C type spec` → "Nothing matches “spec”." (the library copy is found only once one is set).
- Source: `main/text-files.ts` `listTextFiles` keeps text files only.

### 17. Back and Forward look the same with nowhere to go (low)
- In a new tab with no history both buttons are enabled and drawn at full strength; clicking does nothing. VS Code greys
  them out. The store has `canGoBack` and `canGoForward`, used nowhere.
- Repro: `$C call openNote '"Many/Note 12.md"' '{"newTab":true}'; $C eval '[...document.querySelectorAll("button[aria-label=Back],button[aria-label=Forward]")].map(b=>b.disabled)'` → `[false,false]`.
- Source: `NoteView.tsx:448-465`.

### 18. In a narrow split the "Deleted on disk" notice's buttons cover its text (low)
- With four splits and the side panel open, the notice wraps a word a line and "Save again" and "Close" are drawn over
  "is still", Close running past the notice's edge, with a sideways scrollbar under the split.
- Repro: a note deleted outside Stone open in the fourth of four splits, `$C run toggle-panel`, `$C shot` (see
  `<audit>/narrow-deleted.png`).

### 19. The "+" for a new tab is still scrolled out of sight with many tabs (low)
- First audit nav 9 noted it; decision 48 fixed the wheel and the fades but not this. With 20 tabs and the last one
  active, the strip stops 24 px short and "New note in a new tab" sits past the edge. Obsidian keeps "+" after the last
  visible tab.
- Repro: open Note 01 … Note 20 with `call openNote … '{"newTab":true}'`;
  `$C eval 'const s=document.querySelector(".tabstrip__tabs"); s.scrollLeft+"/"+(s.scrollWidth-s.clientWidth)'` →
  `561/585`, and the "+" is not in the shot.

---

Checked and working: preview tabs (one click replaces, double click and typing keep, a preview tab restored as one);
pinned tabs first, kept by Close others and Close all, ⌘W refused with a toast; Close others and Close to the right
keep the reading tab in front (42); the active tab scrolled into an overflowing strip, the wheel and the fades (48);
Ctrl+Tab by use and Ctrl+1…9 with the caret moved in (25, 27); ⌘⌥← and → in order, wrapping; ⌘⇧T at the tab's place
with its history, skipping a trashed note; Back and Forward by place, to a heading's line (66); decision 611 (a note
opened from the tree, quick open or a link at its top, a tab switched to, reopened or gone Back to where it was); one
note in two splits typing in step, ⌘Z shared; a split closing when its last tab goes; splits right and down, four
columns said in a toast; tabs dragged between splits keeping history and pins; Shift+Enter in quick open putting only
the note beside with the caret in it (115); same-named tabs told apart by folder (124); a rename in Stone followed by
tabs and history; a note renamed or deleted on disk struck through and held (61); a trashed note's tabs closed; tabs,
pins, previews, stacks, text-file and PDF tabs restored on relaunch (49), a missing file's tab saying so and recovering
when it returns; a second window's typing saved when it closes at once; the start page's Recent by opening.
