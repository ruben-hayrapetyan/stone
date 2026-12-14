# Stone usability audit: canvas boards, database views, the Properties panel and the trash (vs Obsidian, Notion and VS Code)

Audited 2026-12-14 against the working tree (786883f, the existing build, `--no-build`), headless through `stone-ctl`.

Fixture vault `<audit>/vault`, made by `<audit>/make-vault.py`: `Projects/Alpha.md` (`status: Doing`, `priority: 2`,
`due: 2026-12-20`, `tags: [project, work]`, `owner: "[[Anna]]"`, `topics: [design, research]`, `done: false`,
`hours: 4`, a `## Part two` and two tasks), `Projects/Beta.md` (Todo, 10, 2026-11-05, `[[Bob]]`, `[research]`, `done:
true`, 6), `Projects/Gamma.md` (Done, 1, 2027-01-02, `[ops]`), `Projects/Delta.md` (no status, `due:
2026-12-20T14:00`); `People/Anna.md`, `People/Bob.md` (`role:`); `Meetings/Kickoff.md`, `Meetings/Review.md` (`date:`,
`attendees: ["[[Anna]]", …]`, `project: "[[Alpha]]"`); `Work/Plan.md` and `Home/Plan.md`; `Journal/2026-12-14.md`.
Boards: `Boards/Main.canvas` (a markdown text card, a card for Alpha, one for `Alpha#Part two`, a link card, a labelled
arrow); `Obsidian.canvas` (written as Obsidian writes it, tabs and one card a line: a group "Research" holding two cards,
a coloured note card, a labelled arrow and a two-way arrow); `Work/Plan.canvas` and `Home/Plan.canvas` (one text card
each). Views are made in the app or with `call saveView`.

```
cd /Users/rubenhayrapetyan/Downloads/Code/stone
A=<audit>; export STONE_CTL_DIR=$A/session
C="node scripts/stone-ctl.mjs"
python3 -I $A/make-vault.py $A/vault
$C launch --fresh --no-build --vault $A/vault
# The board list is a native <select>; these pick a board, set the Nth select under a selector, and read a board view.
board() { $C eval "const s=document.querySelector('.canvasview__head select'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,'$1'); s.dispatchEvent(new Event('change',{bubbles:true}))"; }
pick()  { $C eval "const s=document.querySelectorAll('$1')[$2]; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,'$3'); s.dispatchEvent(new Event('change',{bubbles:true}))"; }
cols()  { $C eval '[...document.querySelectorAll(".board__column")].map(c=>c.querySelector(".board__head .eyebrow").textContent+": "+[...c.querySelectorAll(".board__card b")].map(b=>b.textContent).join(","))'; }
```
A confirmation dialog is answered with `$C dialogs --answer 0` (a number: 0 is the confirm button) before the action.
Card ports show only on hover, so `hover` the card before dragging from one.

Counts: 5 high, 12 medium, 8 low.

---

### 1. Dragging a card between list-valued columns replaces the whole list
- Severity: high
- Stone: a board grouped by `topics` puts Alpha (`[design, research]`) in both "design" and "research". Dragging its
  card from "design" to "ops" writes `topics: [ops]`: "research", which was not touched, is gone too, and the card
  leaves both columns. No undo; the note was not open.
- Expected: Notion boards group only by single-valued properties; where a multi-value is grouped (Obsidian Bases, the
  Kanban plugin) a move swaps the one value, `[ops, research]`. Decision 192 keeps a list a list; this keeps the type and
  loses the items.
- Repro:
  ```
  $C call saveView '{"id":"v1","name":"Topics","icon":"T","kind":"board","source":"notes","folder":"Projects","filters":[],"sorts":[],"groupBy":"topics","columns":["title"]}'
  $C run view-views; cols     # design: Alpha · ops: Gamma · research: Beta,Alpha · No value: Delta
  $C drag 'css=.board__column:nth-child(1) .board__card' 'css=.board__column:nth-child(2) .board__cards' --steps 10 --pause 200
  sed -n 7p $A/vault/Projects/Alpha.md     # topics: [ops]
  ```
- Source: `DatabaseView.tsx` `moveCard` calls `setNoteProperty(relPath, groupBy, value, typeOf(groupBy))`; with the type
  `multi`, `setProperty` writes the dropped column's value as the whole list.

### 2. What is typed in a canvas text card or a view's cell is lost when the view is left by a key, or Stone quits
- Severity: high
- Stone: double-click a text card, type, press ⌘1 (or ⌘2): the board on disk never gets the words, and back on the board
  the card shows its old text. The same with `quit` (⌘Q) while the card is open: the textarea held "Work board and more",
  the file kept "Work board". A table cell typed into and left with ⌘1 loses its text the same way. A click elsewhere,
  ⌘P or ⌘K first move the focus, so those save.
- Expected: decision 452 writes a canvas change when the canvas is left or Stone quits; VS Code saves a field's edit
  when focus leaves for any reason. The card's and the cell's drafts are not part of what is held.
- Repro:
  ```
  $C run view-canvas; board Home/Plan.canvas
  $C click 'text=Home board' --double; $C press End; $C type ' and more'
  $C press Mod+1; grep -c 'and more' $A/vault/Home/Plan.canvas          # 0
  # cell: finding 3's "Todo" view, whose first row is Beta
  $C run view-views; $C click 'css=.dbtable tbody tr:first-child td:nth-child(2)'; $C press Mod+A; $C type Blocked
  $C press Mod+1; sed -n 2p $A/vault/Projects/Beta.md                    # status: Todo
  # quit: as the first three lines, then
  $C quit; grep -c 'and more' $A/vault/Home/Plan.canvas                   # 0
  ```
- Source: `CanvasTextCard.tsx` and `DatabaseView.tsx` `Cell` commit only `onBlur`; the view unmounts with the field
  focused and no blur is sent, and `flushSaves` holds nothing for them.

### 3. A note added from a filtered view takes the first words typed in front of its frontmatter
- Severity: high
- Stone: a view of Projects filtered by `status is Todo`, New, name "Eta", Enter. The note opens with
  `---\nstatus: Todo\n---\n\n` and the caret at 0, before the hidden frontmatter. Typing "Typed later. " gives
  `Typed later. ---\nstatus: Todo\n---`: the frontmatter is no longer at the top, so the note has no properties and
  leaves the view it was made in. Waiting 2.5 s before typing makes no difference.
- Expected: decision 423's point is that the note stays in the view; the caret goes to the body below the frontmatter, as
  a new note from a template with properties would put it.
- Repro:
  ```
  $C call saveView '{"id":"v2","name":"Todo","icon":"T","kind":"table","source":"notes","folder":"Projects","filters":[{"property":"status","op":"is","value":"Todo"}],"sorts":[],"groupBy":null,"columns":["title","status"]}'
  $C run view-views; $C click 'css=.dbview__tools >> text=New'; $C type Eta; $C press Enter
  $C doc | head -12                        # content "---\nstatus: Todo\n---\n\n", selection from 0
  $C type 'Typed later. '; cat $A/vault/Projects/Eta.md
  ```
- Source: `DatabaseView.tsx` `addRow` opens the note through `newNote` and then writes the frontmatter with
  `notes.save`; the open editor takes it in as an outside change and leaves the caret at 0.

### 4. Editing a number written with a leading zero rewrites it bare, and Stone reads it back as another number
- Severity: high
- Stone: `zip: "02134"` makes the column a number (its text is all digits). In the Properties panel, change the last
  digit: the file gets `zip: 02135`, which the indexer's YAML reads as octal, 1117; the views show 1117. A table cell
  does the same (`phone: "0049301234"` edited became `phone: 0049301235`, a string only because 9 is not octal). The
  value the user typed is not the value saved.
- Expected: decisions 177 and 191 quote whatever YAML would misread; digits with a leading zero are such a value, as
  Obsidian keeps a text property text.
- Repro:
  ```
  printf -- '---\nzip: "02134"\n---\n# Office\n' > $A/vault/People/Office.md
  $C call openNote '"People/Office.md"'; $C run properties
  $C click 'css=#prop-zip'; $C press End; $C press Backspace; $C type 5; $C press Tab
  sed -n 2p $A/vault/People/Office.md       # zip: 02135
  $C state notes                            # Office's frontmatter: "zip": 1117
  ```
- Source: `shared/frontmatter.ts:230`, `propertyScalar` returns a `number` value bare; `properties.ts` `typeOfValue`
  types the quoted string `"02134"` as a number.

### 5. A double-click on "Save view" deletes the view, and Delete view never asks
- Severity: high
- Stone: with a saved view, click Board (a draft starts, "Save view" shows where the trash icon was). Double-click Save
  view near its right edge: the first click saves, the trash icon takes its place, and the second click deletes the view
  with its filters, sorts and rollups. "No views yet". No confirmation, no toast, no Undo. A single click on the icon
  does the same.
- Expected: moving a note to the trash asks or offers Undo (decisions 122, 181); a view built with filters and rollups
  deserves the same. Notion moves a deleted view to its trash.
- Repro:
  ```
  $C call saveView '{"id":"v3","name":"Projects","icon":"P","kind":"table","source":"notes","folder":"Projects","filters":[],"sorts":[],"groupBy":null,"columns":["title","status"]}'
  $C run view-views; $C click label=Board
  $C eval 'document.evaluate("//button[contains(.,\"Save view\")]",document,null,9,null).singleNodeValue.getBoundingClientRect().right'   # 1249
  $C click 1240,71 --double; $C snapshot | grep 'No views yet'
  ```
- Source: `DatabaseView.tsx:1072-1085` draws Save view and Delete view in one place; `store.ts` `deleteView` removes it
  from settings at once.

### 6. Clicking a canvas card rewrites the board's file
- Severity: medium
- Stone: on `Obsidian.canvas`, one click on a card (no movement) writes the file 600 ms later: Obsidian's tab-indented,
  one-card-a-line layout becomes two-space JSON, every line changed. Every click on any board writes it again, so a sync
  client and Git see a change for each selection, and the board list's order (newest first) moves.
- Expected: Obsidian writes a board only when it changes; decision 320 keeps what the file holds, and a selection is not
  a change.
- Repro:
  ```
  $C run view-canvas; board Obsidian.canvas; md5 $A/vault/Obsidian.canvas
  $C click text=Outside; md5 $A/vault/Obsidian.canvas; head -5 $A/vault/Obsidian.canvas
  ```
- Source: `CanvasView.tsx:323-329` saves on every pointer-up after a `move`, moved or not; `canvas-text.ts` writes
  `JSON.stringify(…, null, 2)`.

### 7. An arrow can't be selected, removed or labelled
- Severity: medium
- Stone: an arrow drawn by mistake (or one from Obsidian) can't be clicked: the SVG has `pointer-events: none`, so a
  click deselects; Delete does nothing; right-click shows nothing. The only way to remove it is to delete one of its
  cards, which removes every other arrow of that card too. Arrows Stone draws can't be given a label or ends either.
- Expected: Obsidian selects an arrow on click, deletes it with Delete and edits its label on double-click.
- Repro:
  ```
  $C run view-canvas; board Boards/Main.canvas
  $C hover 'css=[data-node-id=l1]'; $C drag 'css=[data-node-id=l1] .cnode__port--right' 'css=[data-node-id=f2]' --steps 8
  $C eval 'getComputedStyle(document.querySelector(".canvasview__edges path")).pointerEvents'    # none
  $C click 302,393; $C press Delete; grep -c fromNode $A/vault/Boards/Main.canvas                 # still 2
  ```
- Source: `CanvasView.tsx:521-549`, the edges have no handlers.

### 8. A board can't be named, renamed, moved or deleted in Stone, and two new boards both read "Canvas"
- Severity: medium
- Stone: "+ Canvas" makes `Canvas.canvas` at the vault root, then `Canvas 2.canvas`, without asking a name; the list
  shows both as "Canvas" (the entry added is named "Canvas" whatever the file is called). Nothing in the canvas view,
  the palette or the tree renames, moves or deletes a board: the tree lists only notes and folders, so `Boards/` reads
  "0 notes" and looks empty, and the palette has only "Go to canvas". The preload's `canvas.remove` is never called.
- Expected: VS Code and Obsidian treat a board as a file: named on creation, listed in the explorer, renamed, moved and
  trashed there.
- Repro:
  ```
  $C run view-canvas; $C snapshot | grep 'button "Canvas"'     # the second one, in the board bar, is "+ Canvas"
  $C click <its ref>; $C click <its ref>
  $C eval '[...document.querySelectorAll(".canvasview__head option")].map(o=>o.value+"=>"+o.textContent)'
  ls $A/vault      # Canvas.canvas, Canvas 2.canvas
  $C run view-notes; $C snapshot | grep -i boards    # "Boards, 0 notes", no child rows
  $C commands canvas
  ```
- Source: `CanvasView.tsx:437-448` (`create('', 'Canvas')`, the list entry named `'Canvas'`); `Sidebar.tsx` rows are
  `note` or `folder` only.

### 9. A board deleted or moved on disk while open stays on screen under another board's name
- Severity: medium
- Stone: with `Home/Plan.canvas` open, delete it (or rename its folder) outside Stone. The list drops it and now reads
  "Main", but the surface still shows "Home board". Choosing Main from the list does nothing, as it is already selected;
  another board must be chosen first. Each change to the ghost board, a new card or even a click on a card, is refused
  with ""Plan.canvas" is no longer on disk, so this change was not saved." (decision 455), and what was typed is gone.
- Expected: VS Code marks an editor whose file was deleted "(deleted)"; the view should say the board is gone, or move to
  another board and name it truly.
- Repro:
  ```
  $C run view-canvas; board Home/Plan.canvas
  python3 -c "import os; os.remove('$A/vault/Home/Plan.canvas')"
  $C eval 'document.querySelector(".canvasview__head select").value'     # Boards/Main.canvas
  $C eval '[...document.querySelectorAll("[data-node-id]")].map(n=>n.textContent)'   # ["Home board"]
  $C click 'text=Text card'; $C type x; $C press Escape; $C state toasts
  ```
- Source: `CanvasView.tsx:121-131` relists but keeps `relPath`; the `<select>` is controlled with a value it no longer
  offers.

### 10. Backspace in Settings deletes the selected canvas card behind it
- Severity: medium
- Stone: select a card, open Settings (⌘,), Tab to a section button, press Backspace: "1 card deleted." The canvas's
  key handler is on the window and only steps aside for text fields, so any modal's button passes Delete and Backspace
  to the board underneath. Undo in the toast brings it back.
- Expected: keys pressed in a dialog stay in the dialog; decision 181 is about a stray key costing a card.
- Repro:
  ```
  $C run view-canvas; board Work/Plan.canvas; $C click 'text=Work board'
  $C press Mod+,; $C press Tab; $C press Backspace; $C state toasts      # "1 card deleted."
  ```
- Source: `CanvasView.tsx:374-387` ignores `modalOpen()`.

### 11. A folder holding a board, a picture or a PDF says it holds nothing, in the tree, the trash dialog and the trash
- Severity: medium
- Stone: `Boards/` holds `Main.canvas`. The tree says "Boards, 0 notes"; Delete asks "Move "Boards" and everything in
  it to the trash? — 0 notes inside."; the trash row reads "folder · 0 notes · 1.2 kB", its preview lists nothing, and
  the header says "1 note" for that one folder. Someone who believes it empty may then Empty trash, "This cannot be
  undone."
- Expected: decision 511 says where an entry came from; the trash and the dialog should say what a folder holds, boards
  and files included (Finder's and VS Code's counts are items).
- Repro:
  ```
  $C run view-notes; $C dialogs --answer 0; $C call deleteFolder '"Boards"'; $C dialogs    # "0 notes inside."
  $C run view-trash; $C snapshot | sed -n '/heading "Trash"/,/Restore/p'                    # "1 note", "folder · 0 notes"
  $C click text=Boards; $C eval 'document.querySelector(".trash__preview").innerText'      # empty
  ```
- Source: `store.ts` `deleteFolder` counts notes only; `vault/trash.ts` `measure` and `notesUnder` count `.md` only;
  `TrashView.tsx` heads the list "N notes" for N entries.

### 12. A board shows only the columns its notes already have, so a card can't be moved to a new value
- Severity: medium
- Stone: a board of Projects filtered by `status is not Done` and grouped by status has "Doing", "Todo" and "No value":
  there is no "Done" to drag a finished card into. The same in any vault where no note has a value yet.
- Expected: Notion draws a column for every option of the property, empty or not; Stone already infers the options
  (`PropertyDef.options`).
- Repro:
  ```
  $C call saveView '{"id":"v4","name":"Open","icon":"O","kind":"board","source":"notes","folder":"Projects","filters":[{"property":"status","op":"is-not","value":"Done"}],"sorts":[],"groupBy":"status","columns":["title"]}'
  $C run view-views; cols        # Doing: Alpha · Todo: Beta · No value: Delta
  ```
- Source: `shared/view-query.ts:132` `groupRows` makes columns from the rows alone.

### 13. A view's unsaved changes are dropped without a word
- Severity: medium
- Stone: switching a view to Board, grouping it and adding a filter makes a draft with a "Save view" button. ⌘1 then ⌘2,
  or a click on another view's tab, and the view is a table again with no filter; nothing asked or said so.
- Expected: Notion saves a view's layout as it is changed; VS Code asks before discarding unsaved changes.
- Repro:
  ```
  $C run view-views; $C click label=Board; $C click text=Configure; pick '.builder select' 2 status
  $C run view-notes; $C run view-views
  $C eval '[...document.querySelectorAll(".dbview__kind[aria-pressed=true]")].map(b=>b.ariaLabel)'   # ["Table"]
  ```
- Source: `DatabaseView.tsx` keeps the draft in component state.

### 14. A note added from a view filtered by tag isn't given the tag, so it leaves the view at once
- Severity: medium
- Stone: a view filtered `tag is #project` (the empty state's own example, "every note tagged #project"). New makes an
  empty note with no `tags:`, which the view no longer lists. A `folder is …` filter is dropped the same way.
- Expected: decision 423: the note reads back with the filters' values; `tags: [project]`.
- Repro:
  ```
  $C call saveView '{"id":"v5","name":"Tagged","icon":"#","kind":"table","source":"notes","folder":"","filters":[{"property":"tag","op":"is","value":"#project"}],"sorts":[],"groupBy":null,"columns":["title"]}'
  $C run view-views; $C click 'css=.dbview__tools >> text=New'; $C type Epsilon; $C press Enter
  $C doc | head -3          # content ""
  ```
- Source: `shared/view-query.ts` `newRowFrontmatter` leaves out every built-in property, `tag` among them.

### 15. A day with a time shows as an empty date field, and a day picked there drops the time
- Severity: medium
- Stone: Delta's `due: 2026-12-20T14:00` shows "2026-12-20 14:00" in the table. Clicking the cell opens a date field
  that is empty; the Properties panel's `due` field is empty too, as if unset. Picking 21 Dec writes `due: 2026-12-21`:
  the 14:00 is gone.
- Expected: Obsidian has a "Date & time" type with a field for both; at least the field shows the day and keeps the time.
- Repro:
  ```
  $C call saveView '{"id":"v6","name":"Due","icon":"D","kind":"table","source":"notes","folder":"Projects","filters":[],"sorts":[],"groupBy":null,"columns":["title","due"]}'
  $C run view-views; $C click 'text=2026-12-20 14:00'; $C eval 'document.activeElement.type+" ["+document.activeElement.value+"]"'   # date []
  $C type 12212026; $C press Enter; sed -n 3p $A/vault/Projects/Delta.md    # due: 2026-12-21
  $C call openNote '"Projects/Delta.md"'; $C run properties; $C eval 'document.querySelector("#prop-due").value'   # ""
  ```
- Source: `DatabaseView.tsx` `Cell` and `PropertyValue.tsx` `inputTypeFor` use `type="date"` for any date value.

### 16. A filter's `is` doesn't match a checkbox or a relation as the table shows it
- Severity: medium
- Stone: the table shows `done` as "Yes"/"No" and `owner` as "Anna", but `done is Yes` and `owner is Anna` match no
  note; only `done is true` and `owner is [[Anna]]` do.
- Expected: decision 225 reads a filter's values "as the cells show them".
- Repro:
  ```
  $C call saveView '{"id":"v7","name":"Done","icon":"D","kind":"table","source":"notes","folder":"","filters":[{"property":"done","op":"is","value":"Yes"}],"sorts":[],"groupBy":null,"columns":["title","done"]}'
  $C run view-views; $C eval 'document.querySelector(".dbview__count").textContent'   # 0 (1 with "true")
  # the same with {"property":"owner","op":"is","value":"Anna"}: 0, and 1 with "[[Anna]]"
  ```
- Source: `shared/view-query.ts` `matches` compares `valueToStrings`, while cells show `formatProperty`.

### 17. "Add a property" with a name the note already has empties that property
- Severity: medium
- Stone: on Beta (`priority: 10`), Add a property, type `priority`, Enter: the file gets `priority:` and the field is
  empty. ⌘Z in the note brings it back, if noticed.
- Expected: Obsidian moves to the existing property; nothing is overwritten by naming one.
- Repro:
  ```
  $C call openNote '"Projects/Beta.md"'; $C run properties
  $C click 'text=Add a property'; $C type priority; $C press Enter; sed -n 3p $A/vault/Projects/Beta.md   # priority:
  ```
- Source: `SidePanels.tsx` Enter in the name field calls `setScalar(named, '')` whether or not the key exists.

### 18. Two boards of one name read the same in the board list (low)
- `Work/Plan.canvas` and `Home/Plan.canvas` are both "Plan" in the list, with nothing to tell them apart; decision 511
  added the folder to the trash for the same reason.
- Repro: `$C run view-canvas; $C eval '[...document.querySelectorAll(".canvasview__head option")].map(o=>o.textContent)'`.

### 19. Leaving the canvas view forgets the board (low)
- On `Work/Plan.canvas`, ⌘1 then ⌘3 shows `Boards/Main.canvas`, the newest file, not the board left.
- Repro: `$C run view-canvas; board Work/Plan.canvas; $C run view-notes; $C run view-canvas;
  $C eval 'document.querySelector(".canvasview__head select").value'` → `Boards/Main.canvas`.

### 20. Board columns name and order values unlike the table, and some take a drop only to refuse it (low)
- Grouped by `priority`, columns run 1, 10, 2, 3; by `done`, "false"/"true" where the table says No/Yes; by `owner`,
  "[[Anna]]" where the table says Anna; by `folder`, root notes are "No value" where the trash says "Vault root". Grouped
  by `folder` or `title`, a card can be dragged and dropped, then an error toast says "folder" comes from the file itself.
- Repro: `pick '.builder select' 2 priority; cols` (and `done`, `owner`); a board view grouped by `folder`, then
  `$C drag 'css=.board__column:nth-child(1) .board__card' 'css=.board__column:nth-child(2) .board__cards' --steps 10 --pause 200`.
- Source: `groupRows` sorts with `localeCompare` and keys by `valueToStrings`; `BoardShape`'s `editable` allows every
  built-in but `tag` and `edited`.

### 21. A card for part of a note shows its markdown run together (low)
- "Alpha › Part two" reads "The second part of Alpha. - [ ] Draft the brief @2026-12-01 - [x] Kick off": task markers
  and dashes shown, lines joined, where the whole-note card's excerpt drops the markup and a text card draws markdown
  (decision 510).
- Repro: `board Boards/Main.canvas; $C snapshot | grep 'Part two' -A1`.

### 22. A card for a missing PDF or board looks like one that is there (low)
- `Docs/spec.pdf` and `Gone.canvas`, neither in the vault, show their names as usual; only a missing note's card says
  "This note is no longer in the vault." (decision 316 names the file).
- Repro: a board with file cards for both; `$C snapshot`.

### 23. A long text card is cut off with no scroll or fade (low)
- A 15-line card 100 px high shows four lines; the rest can't be reached without resizing, and nothing shows it is cut
  (`.cnode__text { overflow: hidden }`, scrollHeight 279 against 74). Note cards fade their last line; Obsidian scrolls.
- Repro: give a text card 15 lines on disk, `$C eval` its `.cnode__text` scrollHeight and clientHeight.

### 24. Only notes can be added to a board (low)
- "Note card" offers notes alone; a picture, a PDF, another board or a web page, all of which Stone draws and opens
  (decisions 316, 321, 322), can only be put on a board by editing its file.
- Repro: `$C click 'text=Note card'; $C type canvas` → "No note matches".

### 25. A checkbox written `True` shows unticked in the Properties panel (low)
- `done: True` is true to the index (views show Yes), but the panel compares the raw text with `true` and leaves the box
  empty.
- Repro: write `done: True` in Gamma; `$C call openNote '"Projects/Gamma.md"'; $C run properties;
  $C eval 'document.querySelector("#prop-done").checked'` → false.
- Source: `PropertyValue.tsx`, `readFrontmatterKey(content, name) === 'true'`.

Checked and working: boards listed as the disk changes (459) and an outside change shown on an open board (453); a note
renamed in Stone retargets the cards of the open board (212, 462); a change to a deleted board refused (455); the
picker's search with folders beside names (182), new cards placed clear of others (200), Delete with Undo (181); text
cards drawn as markdown (510); arrow labels, two-way heads, groups beneath cards and arrows over groups (318, 319, 327,
430); a board opened centred on its cards (431); a missing note's card and its double-click; a board drop onto a relation
column quoted (`owner: '[[Bob]]'`, 191); relations in properties following a rename (440); rollups count, sum, latest
and list, one per related note (227); the timeline's "Dates from" with `due` and `edited` (509); views naming rows by
file (508); the trash's "from" folder (511), restoring a folder with its board, and restoring a note beside one that
took its name ("Restored to Work/Plan 2.md").
