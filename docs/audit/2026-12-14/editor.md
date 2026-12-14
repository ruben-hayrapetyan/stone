# Stone usability audit: writing in the editor (vs Obsidian and VS Code)

Audited 2026-12-14 against the working tree (23eaf2b), headless through `stone-ctl`, with the existing build
(`--no-build`).

Fixture vault `<audit>/vault`, built by `<audit>/fixture/build.py <audit>/vault`: `Tables.md` (a table with right
and centre columns, a row whose code span `` `a | b` `` splits it into four cells, a `[[Links\|alias]]` cell);
`Table2.md` (code, bold, `$x^2$` and `<br>` in cells); `Table3.md` (a table without outer pipes, a table inside a
`> [!note]` callout); `T4.md` and `Close.md` (small tables); `Nested.md` (a table indented under a list item);
`Callouts.md` (note with no title, `[!tip]-`, `[!warning]+`, `[!my-custom-type]`, `[!faq]`, a bold title, a callout
nested in a callout); `Callouts2.md` (one callout of each of Obsidian's 28 type names, plus `my-tip`, none titled);
`Tasks.md` (Obsidian Tasks: `📅` overdue, today and later, `⏳`, `🛫`, `🔁 every week on Monday`, `🔁 every day when
done`, `🔁 every month on the last`, `⏫ 🔼 🔽 ⏬ 🔺`, `[-]` with `❌`, `[x]` with `✅`, `[/]`, `➕`); `Overdue.md` (the
same task written in Stone's syntax and in Obsidian's); `Links.md` and `Target.md` (wikilinks, alias, heading and
block links, markdown links with `<…>` and `#slug`, autolinks, a missing note, a section embed); `Comments.md`;
`Headings.md` (ATX, setext, closing hashes); `Setext Title.md` and `Readme.md` (a setext first heading that repeats
the name); `Front Title.md` (frontmatter, `# Front Title ##`); `Math.md`; `Footnotes.md` (`[^1]`, `[^note]`, an
inline `^[…]`); `Words.md`, `Words2.md`, `Words3.md` (word counts); `Toc.md`, `Toc2.md` (contents blocks); `Html.md`;
`Plain.md` (scratch). Today was 2026-12-14. Exports went to `<audit>/export/`.

```
cd /Users/rubenhayrapetyan/Downloads/Code/stone
A=<audit>; export STONE_CTL_DIR=$A/session
C="node scripts/stone-ctl.mjs"
python3 $A/fixture/build.py $A/vault
$C launch --fresh --no-build --vault $A/vault
CELL='css=.note[data-focused="true"] [data-row="1"][data-col="0"]'    # a table cell; change row and col as needed
```
A note just written to disk can take a second to be indexed; `call openNote` before that says "That note is no
longer in the vault." Pastes are sent as a synthetic `paste` event (`<audit>/paste.js`), never through the
system clipboard.

Counts: 4 high, 14 medium, 7 low.

---

### 1. Typing in a table cell is not in the note until the cell is left: ⌘W and Quit lose it, ⌘S doesn't save it
- Severity: high
- Stone: click a cell, type ` typed`, press ⌘W: the tab closes and the file never gets the words; opened again, the
  cell reads `Apples`. The same with Stone › Quit Stone from the menu. ⌘S while still in the cell writes nothing,
  and the header says "Saved" the whole time (the note's `dirty` is false). Leaving the cell by a click, Tab,
  Escape, the arrow, quick open, or the tab's × button does keep the words.
- Expected: VS Code and Obsidian treat a cell's text as the note's: closing, quitting or saving keeps it, and the
  unsaved dot shows while it is unwritten. Stone's own decisions 128, 129 and 475 close every other way typing was
  lost on closing or saving.
- Repro:
  ```
  $C call openNote '"Close.md"'; $C click "$CELL"; $C press End; $C type ' typed'
  $C snapshot | grep '"Saved"'                     # Saved
  $C press Mod+S; cat $A/vault/Close.md            # no "typed"
  $C press Mod+W; cat $A/vault/Close.md            # still no "typed"; reopened, the cell reads Apples
  ```
- Source: `editor/widgets.ts:1317`, the table is written only from the cell's `focusout`; nothing writes a cell
  when its editor is closed or saved.

### 2. A slash command picked after words on a line deletes the words
- Severity: high
- Stone: `Keep these words. /heading 2` + Enter leaves the line `## `; the words are gone (Undo brings them back).
  The same for every block command: `- [ ] buy milk /to-do` → `- [ ] `, `Some quote text /callout` →
  `> [!note] `. Inside a callout, `> /to-do` drops the `>` and the task leaves the callout; in a numbered list,
  `2. /heading 3` drops the `2.`.
- Expected: Obsidian's and Notion's block menus turn the line into the block and keep its words, or insert at the
  caret; a callout's or list's marks stay (decision 491 keeps them for Mod+Enter).
- Repro:
  ```
  $C call openNote '"Plain.md"'; $C click 'css=.note[data-focused="true"] .cm-content'
  $C select 0 0 --text $'Keep these words.\n'; $C select 17
  $C type ' /heading 2'; $C press Enter; $C doc | head -2           # "## \n"
  $C select 0 0 --text $'> [!tip] Tip\n> \n'; $C select 15
  $C type '/to-do'; $C press Enter; $C doc | head -2                # "> [!tip] Tip\n- [ ] \n"
  ```
- Source: `editor/slash.ts:257`, `const start = block.wholeLine ? line.from : from` replaces from the start of the
  line to the caret.

### 3. Editing a cell of a table indented under a list item takes the table out of the item
- Severity: high
- Stone: `Nested.md` holds a table indented two spaces under `- Shopping list`. Type `2` into the Qty cell and press
  Escape: the table is written back with no indent, so it no longer belongs to the item; the list is split in two
  (a numbered list would restart its numbers on GitHub). The table is drawn and edited, so nothing warns.
- Expected: the table keeps its place, as decision 380 keeps it in the item for print and export.
- Repro:
  ```
  $C call openNote '"Nested.md"'
  $C click 'css=.note[data-focused="true"] [data-row="1"][data-col="1"]'; $C press End; $C type 2; $C press Escape
  cat $A/vault/Nested.md                          # "| Item | Qty |" now at column 0
  ```
- Source: `shared/table-model.ts:13` reads a row with leading spaces; `editor/table.ts` `serialize` writes rows
  without them.

### 4. A `#` at the end of a word opens tag suggestions that take the next Enter: `C#` Enter writes `C#a`
- Severity: high
- Stone: in a vault with any tag, type `I write C#` and press Enter to start a new line: the list of tags is open
  (all of them, since nothing follows the `#`), Enter accepts the first, and the line becomes `I write C#a`, with
  no new line. The same after `issue #`, and inside a markdown link's `(Target.md#`.
- Expected: Obsidian suggests tags only for a `#` that starts a word, and a tag needs a character after it; Enter
  after `C#` starts a new line.
- Repro:
  ```
  $C call openNote '"Plain.md"'; $C click 'css=.note[data-focused="true"] .cm-content'
  $C select 0 0 --text $'\n'; $C type 'I write C#'; $C snapshot | grep -A2 listbox
  $C type '\nNext line'; $C doc | head -2          # "I write C#aNext line"
  ```
- Source: `editor/Editor.tsx:555`, `tagSource` matches `#[…]*` with no word boundary before it and accepts an empty
  tag.

### 5. A row with more cells than the header becomes a column with an empty header, written into the file on the first edit
- Severity: medium
- Stone: in `Tables.md` the row `| Pears | 12 | `a | b` code |` has four cells (GFM splits on the pipe inside code).
  The editor draws a fourth column with an empty header. Typing in any other cell and pressing Tab writes a fourth
  header cell and rule: `| Name | Qty | Notes |         |`. The HTML export writes three `th` and four `td`.
- Expected: GFM, GitHub and Obsidian ignore cells past the header's count; an edit elsewhere leaves the table's
  shape alone (decision 210 leaves an untouched table as written).
- Repro:
  ```
  $C call openNote '"Tables.md"'; $C click "$CELL"; $C press End; $C type X; $C press Tab
  head -5 $A/vault/Tables.md                       # header now has a fourth, empty column
  ```
- Source: `editor/table.ts:53` `widthOf` takes the widest row.

### 6. A table inside a callout or a quote is drawn as pipes
- Severity: medium
- Stone: `> | Col | Val |` / `> | --- | --- |` / `> | x | 1 |` in a callout shows three lines of pipes and dashes.
  The HTML export draws it as a table.
- Expected: Obsidian draws a table inside a callout; the export already does. (Related and left by decision 332: a
  table written without outer pipes, `Name | Qty`, is no table in the editor, and the export joins its lines into
  one paragraph, `Name | Qty --- | --- Apples | 3 …`.)
- Repro: `$C call openNote '"Table3.md"'; $C eval 'document.querySelectorAll(".note[data-focused=\"true\"] table").length'`
  → 0; `$C shot $A/t3.png --target 'css=.note[data-focused="true"] .cm-content'`.
- Source: `shared/table-model.ts:13`, `TABLE_ROW_RE` wants `|` first on the line.

### 7. A link in a table cell can't be followed or previewed
- Severity: medium
- Stone: `[[Links\|alias]]` in a cell is drawn as a link, but a click puts the caret in the cell, ⌘-click and
  ⌥-click do the same, and hovering shows no card. The note is unchanged afterwards.
- Expected: Obsidian follows a link in a table cell on click; Stone follows a link anywhere else on one click
  (decision 67) and previews it on hover.
- Repro:
  ```
  $C call openNote '"Tables.md"'
  $C click --mods Mod 'css=.note[data-focused="true"] [data-row="3"][data-col="2"] .tok-wikilink'
  $C state activeRelPath                            # still Tables.md
  $C hover 'css=.note[data-focused="true"] [data-row="3"][data-col="2"] .tok-wikilink'; $C snapshot | grep tooltip
  ```
- Source: `editor/widgets.ts` `TableWidget.ignoreEvent` returns true, so the editor's click and hover handlers
  never see the cell; the widget has no link handling of its own.

### 8. ⌘Z in a table cell can't undo the table's own edits
- Severity: medium
- Stone: type in the last cell and press Enter (a row is added), type `Z`, then ⌘Z three times: the first removes
  `Z`, the rest do nothing, and the new row stays. Only Escape and ⌘Z in the text takes back the row, then the
  cell's text, one at a time.
- Expected: Obsidian's ⌘Z in a cell undoes the table's last change, rows and cells alike.
- Repro:
  ```
  $C call openNote '"T4.md"'; $C click 'css=.note[data-focused="true"] [data-row="2"][data-col="1"]'
  $C press End; $C type Q; $C press Enter; $C type Z
  $C press Mod+Z; $C press Mod+Z; $C press Mod+Z; $C doc | head -3     # the empty row added by Enter is still there
  ```

### 9. Fifteen of Obsidian's callout types are drawn as the grey unknown callout
- Severity: medium
- Stone: `abstract`, `summary`, `tldr`, `todo`, `hint`, `important`, `check`, `question`, `help`, `faq`,
  `attention`, `failure`, `fail`, `missing` and `cite` are grey with the `i` glyph, as an unknown type is
  (decision 324). The export draws them blue (info).
- Expected: Obsidian's 13 types and their aliases each have a colour and icon: `question`/`help`/`faq` orange `?`,
  `todo` blue check, `failure`/`fail`/`missing` red, `hint`/`important` as `tip`, `attention` as `warning`, `cite` as
  `quote`. Stone's own nested-callout tint already names `question`, `abstract`, `summary`, `todo`, `hint`, `check`
  and `attention`.
- Repro: `$C resize 1280x2000; $C call openNote '"Callouts2.md"'; $C shot $A/c2.png --target 'css=.note[data-focused="true"] .cm-content'`.
- Source: `styles/notion.css`, the panel colours list `note info tip success done warning caution danger error bug
  quote example` only; the `tok-callout-under-*` list beside it has more.

### 10. A callout with no title shows an empty title row
- Severity: medium
- Stone: `> [!note]`, `> [!faq]`, `> [!warning]` and `> [!my-tip]` with nothing after the type draw only the glyph
  above the body. The HTML export titles each by its type: "Note", "Faq", "Warning".
- Expected: Obsidian titles an untitled callout by its type; decision 324 says an untitled one "is titled by its
  type", as the export does.
- Repro: `$C call openNote '"Callouts.md"'; $C eval '[...document.querySelectorAll(".note[data-focused=\"true\"] .tok-line-callout-first")].map(l => l.innerText.replace(/[⠿▾\n]/g,"").trim())'`
  → first entry `""`.

### 11. Obsidian Tasks dates, priorities and repeats are not marked in the editor; an overdue `📅` date isn't red
- Severity: medium
- Stone: `- [ ] Stone overdue @2026-12-01` shows its date red as overdue, `!high` and `&weekly` as chips;
  `- [ ] Tasks overdue 📅 2026-12-01`, `⏫` and `🔁 every week` are plain text. The task list and views read both
  forms (decisions 305–310, 493).
- Expected: the same task looks the same in either syntax, as Stone reads both "so a vault kept with that plugin
  works in both" (decision 305); Obsidian Tasks marks overdue dates.
- Repro: `$C call openNote '"Overdue.md"'; $C eval '[...document.querySelectorAll(".note[data-focused=\"true\"] .tok-due, .note[data-focused=\"true\"] .tok-pri")].map(e => e.className + ":" + e.textContent)'`
  → only the `@`, `~` and `!` tokens.
- Source: `editor/live-preview.ts:142-146`, `DUE_RE`, `SCHED_RE`, `PRI_RE`, `RECUR_TOKEN_RE` know Stone's syntax only.

### 12. A setext first heading that repeats the note's name is shown under the title, and a title rename leaves it
- Severity: medium
- Stone: `Readme.md` begins `Readme` / `======`. The editor shows the title "Readme" and the heading "Readme" under
  it; the HTML export prints it once, as decision 490 reads setext headings for the title. Renamed from the title
  to "Setext New", the file keeps `Setext Title` / `===` (decision 512 renames `#` headings only), so the old name
  shows under the new one. With it: a drawn setext heading keeps its hidden underline as a blank 30 px line, so
  the gap under it is twice an ATX heading's.
- Expected: decision 32's rule, one name shown, whichever way the heading is written.
- Repro:
  ```
  $C call openNote '"Readme.md"'; $C shot $A/readme.png --target 'css=.note[data-focused="true"]'
  $C call openNote '"Setext Title.md"'; $C click 'label=Note title'; $C press Mod+A
  $C type 'Setext New'; $C press Enter; cat "$A/vault/Setext New.md"
  ```

### 13. An inline footnote is numbered among the inline ones only, so two footnotes read "1"
- Severity: medium
- Stone: `A claim[^1] and another[^note]. An inline one^[text] here.` draws `^1`, `^note` and `1`. The export
  numbers them 1, 2, 3 (decision 232).
- Expected: one numbering in the order written, as the export and Obsidian give.
- Repro: `$C call openNote '"Footnotes.md"'; $C click 'label=Note title'; $C eval '[...document.querySelectorAll(".note[data-focused=\"true\"] [class*=footnote]")].map(e => e.textContent)'`
  → `["^1","^note","1",…]`.
- Source: `editor/line-facts.ts:347` `footnoteNumbers` counts inline footnotes alone.

### 14. `[[Note#` offers tags, not the note's headings; Enter writes `[[Target#a]]`
- Severity: medium
- Stone: `[[Tar` lists notes; after `[[Target#` the list shows the vault's tags (`a`, `tag`, `tag/sub`), Enter writes
  `[[Target#a]]`, a link to a heading that doesn't exist. Typing `Sec` closes the list, and the next Enter splits the
  link: `[[Target#Sec` / `]]`. Nothing suggests headings or `^` blocks.
- Expected: Obsidian lists the note's headings after `#` and its blocks after `#^`.
- Repro:
  ```
  $C call openNote '"Plain.md"'; $C click 'css=.note[data-focused="true"] .cm-content'
  $C select 0 0 --text $'See \n'; $C select 4; $C type '[[Target#'; $C snapshot | grep -A3 listbox
  $C press Enter; $C doc | head -2                  # "See [[Target#a]]"
  ```
- Source: `editor/Editor.tsx:502` `wikilinkSource` offers note titles only; `tagSource` (finding 4) takes the `#`.

### 15. Pasting formatted text drops its formatting
- Severity: medium
- Stone: a paste holding `<p>Hello <b>bold</b> <a href="https://x.org">link</a></p><ul><li>one</li><li>two</li></ul>`
  and a table arrives as `Hello bold link` / `one` / `two`: no bold, link, list or table. Stone has an HTML to
  markdown converter (the clipper, decisions 333–410), but a paste doesn't use it.
- Expected: Obsidian converts pasted HTML to markdown by default; ⇧⌘V pastes it plain.
- Repro: `$C eval "globalThis.__paste = {text:'Hello bold link\none\ntwo', html:'<p>Hello <b>bold</b> <a href=\"https://x.org\">link</a></p><ul><li>one</li><li>two</li></ul>'}; $(cat $A/paste.js)"`
  with the caret in `Plain.md`, then `$C doc`.
- Source: no `text/html` handling in `src/renderer/src`.

### 16. A note exported as HTML shows its maths as TeX source
- Severity: medium
- Stone: `$x^2 + y^2 = z^2$` and the `$$` block export as `<span class="md-math" data-tex="…">x^2 + y^2 = z^2</span>`
  and `\int_0^1 x\,dx = \frac{1}{2}`, with no KaTeX in the page, so a browser shows the source. Print sets them.
- Expected: the page shows the equations as the editor and print do; VS Code's markdown preview draws them too.
- Repro: `$C dialogs --answer "\"$A/export/Math.html\""; $C eval "window.stone.exporter.html('Math.md')"`;
  `grep -c -i katex $A/export/Math.html` → 0.
- Source: `shared/markdown-html.ts:264` writes the TeX; `renderer/src/print/index.ts:110` sets it for print only.

### 17. The contents block lists headings inside comments, and names headings by their markup
- Severity: medium
- Stone: a ` ```toc ``` ` block lists `## Parked in an aside` inside a `%%` block and `## Parked in a comment` inside
  `<!-- -->`, which the Outline leaves out (decision 486). It lists `snakecasename` for `## snake_case_name`,
  `Use ab` for ``## Use `a*b` ``, `Beta [[Target|linked]]`, `One %%aside%%`, `Two <!-- c -->`,
  `Three [link](https://x.org)`, `Gamma $x^2$`. The Outline shows `snake_case_name`, `Use a*b`, `Beta linked`, `One`,
  `Two`, `Three link`.
- Expected: decisions 254 and 258, a heading named as the page shows it, and 486, a comment's heading not counted.
- Repro: `$C call openNote '"Toc3.md"'` (or `Toc.md`, `Toc2.md`);
  `$C eval '[...document.querySelectorAll(".cm-toc__link")].map(r => r.textContent)'`; `$C run outline; $C snapshot`.
  `Toc3.md` is `` ```toc\n```\n\n## snake_case_name\n\n%%\n## Parked in an aside\n%%\n\n<!--\n## Parked in a comment\n-->\n\n## Use `a*b`\n ``.
- Source: `editor/live-preview.ts:480` `tocEntries` skips fences only and strips `*_`~` from the source.

### 18. A right-click on a task's box ticks it; a click on a cancelled task's box marks it done
- Severity: medium
- Stone: right-clicking the box of `- [ ] Something` writes `- [x] Something` and opens no menu; on a repeating task
  it also writes the next one. Clicking the box of `- [-] Dropped idea 📅 2026-11-01` writes `- [x]`.
- Expected: a right-click doesn't change the note (Obsidian opens a menu); a cancelled task clicked goes back to
  to do, as Obsidian and Obsidian Tasks toggle it.
- Repro:
  ```
  $C call openNote '"Plain.md"'; $C click 'css=.note[data-focused="true"] .cm-content'
  $C select 0 0 --text $'- [ ] Something\n'; $C click --right 'css=.note[data-focused="true"] .cm-checkbox'; $C doc | head -2
  $C select 0 0 --text $'- [-] Dropped idea\n'; $C click 'label=Note title'
  $C click 'css=.note[data-focused="true"] .cm-checkbox'; $C doc | head -2
  ```
- Source: `editor/live-preview.ts:1804`, the `mousedown` handler checks no button, and sends anything not done to
  done.

### 19. Ticking a task writes no `✅` date, and unticking keeps the old one (low)
- Stone reads `✅ 2026-12-13` but never writes one: ticking `- [ ] Highest ⏫ priority` gives `- [x] Highest ⏫
  priority`; unticking `- [x] Done task ✅ 2026-12-13` gives an open task still carrying its done date. Obsidian
  Tasks adds the date on ticking and removes it on unticking, and its "done" queries read it.
- Repro: `$C call openNote '"Tasks.md"'`; `$C click 'css=.note[data-focused="true"] .cm-line:nth-child(11) .cm-checkbox'`
  and `… :nth-child(17) …`; `$C doc`.

### 20. The word count counts markup the reader doesn't see (low)
- `Alpha beta. ^block-one` / `> [!warning]` / `> Gamma.` / `#tag/sub` shows "7 words": the hidden block id and the
  callout's type count, and a tag counts twice. A reader sees four. Decision 202 counts "only the words a reader
  sees".
- Repro: `$C call openNote '"Words3.md"'; $C eval 'document.querySelector(".status-bar").innerText'`.

### 21. A markdown link to a note gets no hover card (low)
- `[the target](Target.md)` and `[sec](Target.md#second-section)` show nothing on hover; `[[Target]]` shows its card.
  Clicking and Problems treat both kinds alike (decisions 194, 488).
- Repro: `$C call openNote '"Links.md"'; $C hover 'css=.note[data-focused="true"] [data-href="Target.md"]'`, wait,
  `$C snapshot | grep tooltip`.
- Source: `editor/live-preview.ts:1884`, `mouseover` looks for `[data-wikilink]` only.

### 22. ⌘B and ⌘I do nothing in a table cell; rows and columns are added only by ⌥⌘ arrows (low)
- In a cell, ⌘A then ⌘B or ⌘I changes nothing. A cell's right-click menu holds Cut, Copy, Paste and Select All
  only, and no command adds or deletes a row or column; ⌥⌘ arrows and ⌥⌘⌫ do, unannounced. Obsidian's cell menu
  and palette have each.
- Repro: `$C call openNote '"T4.md"'; $C click "$CELL"; $C press Mod+A; $C press Mod+B; $C press Escape; $C doc`;
  `$C click --right "$CELL"; $C popup`.

### 23. A heading or block wikilink reads `Target#Second section` in the editor (low)
- The hover card and the export say `Target › Second section` and `Target › ^blk1`; Obsidian's live preview shows
  `Target > Second section`.
- Repro: `$C call openNote '"Links.md"'; $C snapshot --root 'css=.note[data-focused="true"] .cm-content' | head -6`.

### 24. Maths and `<br>` in a table cell are drawn as source (low)
- A cell draws code, bold and links, but shows `$x^2$ math` and `one<br>two` as typed. Obsidian draws both; `<br>`
  is the usual way to break a line in a GFM cell.
- Repro: `$C call openNote '"Table2.md"'` and `'"Html.md"'`; `$C shot $A/t2.png --target 'css=.note[data-focused="true"] table'`.

### 25. Export as HTML or Markdown is only in the note's "…" menu (low)
- The palette and File menu offer "Export this note as a PDF" and "Export the whole vault"; HTML and Markdown are
  under … › Export as only.
- Repro: `$C commands export`; `$C menu | grep -i export`.

Checked and working: Tab, Shift+Tab, Enter, the arrows and Escape between cells, Tab off the last cell adding a row,
`|` and `\` typed in a cell escaped, a ragged table left as written when only visited, leaving a cell by quick open
or the tab's ×; callout folding without touching the file, hyphenated types, nested callouts; ticking repeating
tasks from the box (weekday rule, "when done", month's last), one undo for the tick and the next task, the
cancelled task never overdue; wikilink, alias, heading-slug and `<…>` links followed, block-link cards, missing notes
marked; `%%` and `<!-- -->` hidden from the word count and the export; setext headings in the Outline and export;
title rename with frontmatter and closing hashes (decision 512); inline maths, `$5 and $10` left as text, code spans
of two backticks; word counts for CJK, `1,000`, `3.14`, code blocks and asides; a URL pasted over a selection makes
a link; undo by word and ⇧⌘Z.
