# Stone usability audit: files, search and code (vs VS Code and Obsidian)

The file tree (rename, move, case-only renames, copies, names in any alphabet, folders typed in another case, the
trash); links and embeds through renames and moves; changes made on disk while a note is open; the vault search
(operators, `-word`, a query of spaces, regex, case, whole word, Replace all, a runaway regex); quick open; tags; the
Links panel; notebooks (Python, JavaScript, bash and zsh sessions, typed input, Run all, Stop, Restart) and blocks run
on their own; the Git status bar item and "Stop showing Git for this vault". Decisions read first: 62, 153 to 155,
169, 176, 179, 184, 185, 214, 275, 282, 283, 364, 366, 434, 435, 440, 441, 444, 480, 484, 489, 495, 496, 513 to 517.
Audited 2026-12-14 on 23eaf2b (decision 517 in the build), headless through `stone-ctl`.

`fixtures/vault.sh <dir>` builds a Git repository on `main` holding **Welcome.md** (links to Plan by name, heading,
alias, path and markdown link, an embed `![[Plan#Steps]]`, pictures by name and by path, links to `Café`, `Привет` and
`日本語`, tags `#Home #proj/alpha`, a plain mention of Ideas); **Projects/Plan.md** (frontmatter `tags: [proj, work]`
and `related: "[[Ideas]]"`, headings Steps and Later); **Projects/Ideas.md** (`#proj/beta #home`, "about the
catalog"); **Notes/home.md** (`#home`, `#Home/garden`, tea lines); **Notes/Search.md** (talo/catalog, C++, runs of
spaces, Foo/foo/FOO, café résumé, tea and toast); **Notes/Runaway.md** (29 a's); **Notes/Señor.md** (name and text in
NFD, as macOS tools and zip archives write them); **Notes/Pic.md** (`![p](../Attachments/pic.png)` relative to the
note, `![q](Attachments/pic.png)` from the root); **Projects/Deep/Rel.md** (relative links to a note, a note and a
picture); **Archive/Old.md**; **Attachments/pic.png**; **Café.md**, **Привет.md**, **日本語.md**; and the code notes
**Python.md** (notebook: `x = 41`, `print(x + 1)`, `input()`, a 10 s tick loop, a `ValueError`, a block after it,
print-then-`input()`), **JS.md** (notebook: `const y`, `y * 10`, `require`), **Shell.md** (notebook: `A=5`,
`read -r line`, `echo "A still $A"`, a `while read` pipe, zsh `Z=7` and `read`, `sleep 20`, `echo` lines then `cat`),
**Snippets.md** (`notebook: false`: JavaScript with `require`, with its own `createRequire`, with none, bash `read`,
`require` with an error on line 1, a shebang, `import * as require`), **Mixed.md** (notebook: Python sleep, bash,
Python error, bash).

```sh
cd /Users/rubenhayrapetyan/Downloads/Code/stone
A=<audit>; export STONE_CTL_DIR=$A/session
C(){ node scripts/stone-ctl.mjs "$@"; }
bar(){ node $A/fixtures/bar.mjs "$@"; }   # the second audit's helper: the run bar under the block holding that text
S(){ C click 'label=Search the vault' >/dev/null; C press Mod+A >/dev/null; C type "$1" >/dev/null; sleep 1.2
     C eval 'document.querySelector(".searchview").innerText'; }   # a query typed into the search view, and what it shows
open(){ C call openNote "\"$1\"" "{\"keep\":true,\"line\":$2}"; }   # the caret on a line, counted from 0
bash $A/fixtures/vault.sh $A/vault
C launch --fresh --no-build --vault $A/vault --settings '{"codeRunConfirmed": true}'
```

Counts: 2 high, 9 medium, 7 low.

---

### 1. Renaming a tag keeps only the first word of the new name, or writes a tag Stone does not read
- Severity: high
- Stone: Rename a tag everywhere, `work` to `my work`, writes `tags: [proj, my]`: "work" is gone and the note now
  carries `#my`, which may already be another tag. `proj/beta` to `2026` writes `#2026`, which decision 364 reads as
  no tag, so the tag vanishes from the tag list. Each says "Renamed across 1 note." with no Undo.
- Expected: a name that is no tag is refused in the dialog, as the tree refuses a bad note name (decision 119):
  Obsidian's tags take no spaces and cannot be all digits. Nothing is written that was not typed.
- Repro:
  ```
  C run rename-tag; C type work; C press Enter; C press Mod+A; C type 'my work\n'
  sed -n 2p $A/vault/Projects/Plan.md               # tags: [proj, my]
  C run rename-tag; C type proj/beta; C press Enter; C press Mod+A; C type '2026\n'
  sed -n 3p $A/vault/Projects/Ideas.md              # An idea about the catalog. #2026 #home
  C run show-tag; C snapshot | grep option          # no #2026, no #proj/beta
  ```
- Source: `src/renderer/src/lib/tag-choices.ts:17` (`tagFromAnswer` keeps `split(/\s/)[0]`), used for the new name by
  `src/renderer/src/tag-actions.ts:32`; `src/main/vault/store.ts:1620-1622` checks only that the name is not empty.

### 2. A stopped runaway regex leaves the last search's rows listed, and Replace all runs the pattern unbounded on the main process
- Severity: high
- Stone: with regex on, `talo` lists 3 matches in 2 notes; then `(a+)+b` is stopped after 3 s with the toast, but the
  view keeps "3 matches in 2 notes" and `talo` highlighted under the new query. Replace all stays enabled. Clicking
  it took 10 s, during which Stone's main process answered nothing (`C eval 1` came back after 8 s), and offered
  "Rewrites 1 match in 1 note"; Replace them rewrote `about` in Ideas.md to `Xout`, a match no row ever showed.
  With a few more a's the freeze doubles per letter.
- Expected: decision 480, "Replace all and its preview … only after the search has listed the notes, so a pattern
  that ran away was stopped there first". A stopped search should clear its rows (VS Code shows the error in place
  of results) and Replace all should be disabled until a search of this query has listed its notes.
- Repro:
  ```
  C run search; C click 'label=Regular expression'
  S talo                                            # 3 matches in 2 notes
  S '(a+)+b'; sleep 5; C state toasts               # "The search was stopped: …"
  C eval 'document.querySelector(".searchview").innerText'   # still talo's rows
  C click 'label=Replace across the vault'; C click 'css=.searchview__replace input'; C type X
  (sleep 1.5; time C eval 1) & C click 'text=Replace all'; wait   # eval waits ~8 s
  C click 'text=Replace them'; git -C $A/vault diff                 # -about +Xout in Projects/Ideas.md
  ```
- Source: `src/renderer/src/components/SearchView.tsx:280` enables Replace all on `hits.length`, which still holds the
  last finished search's rows; `src/main/vault/store.ts:887-913` (`replacements`, used by `replacePlan` and
  `replaceAll`) runs the pattern over every note in the main process with no time limit.

### 3. A picture linked relative to its note is not rewritten when its folder is renamed or the note moves
- Severity: medium
- Stone: renaming `Attachments` to `Media` rewrites `![q](Attachments/pic.png)` but leaves
  `![p](../Attachments/pic.png)` in Notes/Pic.md, which then shows "Missing: p". Moving Projects/Deep/Rel.md to Notes
  rewrites its relative links to notes (`../Welcome.md`, `../Projects/Ideas.md`) but leaves
  `![p](../../Attachments/pic.png)`, which from Notes climbs out of the vault (Stone still draws it only because the
  `stone-file://vault/../..` address is clamped to the root; any other reader of the file finds nothing).
- Expected: decision 484 reads a picture's path from its note's folder, as CommonMark and Obsidian do, and decision
  441 keeps pictures through a folder rename; Obsidian rewrites relative paths on both.
- Repro:
  ```
  C click 'css=[role=treeitem] >> text=Projects'; C click 'css=[role=treeitem] >> text=Deep'
  C click 'css=[role=treeitem] >> text=Rel' --right; C click 'text=Move to…'; C type Notes; C press Enter
  cat $A/vault/Notes/Rel.md                         # ![p](../../Attachments/pic.png) kept
  C click 'css=[role=treeitem] >> text=Attachments'; C press F2; C press Mod+A; C type 'Media\n'
  cat $A/vault/Notes/Pic.md                         # Relative: ![p](../Attachments/pic.png) kept
  open Notes/Pic.md 0; C eval '[...document.querySelectorAll(".cm-embed--missing")].map(e=>e.textContent)'   # Missing: p
  ```
- Source: `src/shared/link-rewrite.ts:75-80` (`movedFile`) looks a non-note path up only as written from the root;
  `rewriteMarkdownLink` (`:115-131`) never reads it against the note's folder, and a moved note's own relative
  links to files other than notes are not recomputed.

### 4. The vault search, `file:` and the tree's filter miss a name or text in the other Unicode form
- Severity: medium
- Stone: Notes/Señor.md is named and written in NFD. Quick open finds it by `señor` typed in NFC (decision 283), and
  links find it (282), but the vault search's `file:Señor` and `niño` say "Nothing found", and the tree's filter
  `señor` says "No notes match that search."
- Expected: one rule across Stone, as 282 and 283 set it; Obsidian normalises names.
- Repro:
  ```
  C run search; S 'file:Señor'; S niño               # 0 matches in 0 notes, twice
  C run view-notes; C click 'label=Search notes'; C type señor; C snapshot | grep 'No notes match'
  C press Escape; C run go-to-file; C type señor; C snapshot | grep 'Señor Notes'   # quick open finds it
  ```
- Source: `src/main/vault/search-pattern.ts:20-31` and `:131-137` compare the query and names as typed, with no
  normalising; the tree filter likewise.

### 5. A second operator of the same kind is searched as text
- Severity: medium
- Stone: `tag:proj tag:home` lists Plan, which has no `#home`, with Welcome and Ideas, as "3 notes with similar words";
  only the first `tag:` is an operator, and `tag:home` is looked for as words. `path:Notes path:home` the same.
- Expected: Obsidian takes every operator, so `tag:proj tag:home` means notes with both; at the least a second one
  should not turn into text that matches by similarity.
- Repro: `C run search; S 'tag:proj tag:home'` → "3 notes with similar words", Plan among them; `S 'tag:proj'` lists
  the same three.
- Source: `src/main/vault/search-pattern.ts:75-86`: `take` removes the first `path:`, `file:` and `tag:` only.

### 6. `-path:`, `-tag:` and `-file:` leave nothing out
- Severity: medium
- Stone: `tea -path:Notes` still lists Notes/home and Notes/Search; `intro -tag:proj` still lists Plan, tagged `proj`.
  The result looks filtered and is not: the dash is read as `-word` with the word `path:Notes`, which no note holds.
- Expected: decision 495 adopted Obsidian's `-`, which negates an operator as well as a word.
- Repro: `C run search; S 'tea -path:Notes'` → 3 matches in 2 notes, both in Notes; `S 'intro -tag:proj'` → Plan.
- Source: `src/main/vault/search-pattern.ts:55` (`WITHOUT`) and `:87-91`; `take` (`:75`) needs a space or the start
  before the operator's name.

### 7. Run all in a note with two notebook languages runs them out of order and past a failure
- Severity: medium
- Stone: Mixed.md (Python sleep 3 s and write, bash write, Python `RuntimeError`, bash write) writes
  `sh1`, `sh2-after-failure`, `py1`: both bash blocks run at once, before the Python block above them ends, and the
  last runs after the Python block failed.
- Expected: decision 153, Run all stops at a failing block, as Jupyter and VS Code's Run All do; blocks run top to
  bottom.
- Repro: `open Mixed.md 6; C run run-code-all; sleep 7; cat $A/vault/order.txt`; `bar 'sh2-after'` → Done, `ran`.
- Source: `src/renderer/src/editor/run-code.ts:703` starts every block at once; the order and the stop at a failure
  belong to each language's session queue (`src/main/code-session.ts`, `dropQueue`), not to the note.

### 8. Stopping a bash or zsh notebook block ends its session, and a block waiting at `read` is stopped at 30 s
- Severity: medium
- Stone: after `A=5`, Stop on `sleep 20` shows "Stopped · 2.3 s … The Bash session ended."; the next block prints
  `A still ` with nothing after it. The same at the time limit: `read -r line` left unanswered shows "Stopped at the
  time limit · 30.0 s · The Bash session ended." Stopping a Python block keeps its session.
- Expected: `stopCell`'s comment: an interruptible session "hears the interrupt … so the session and everything the
  note has declared in it survive"; the shells are marked interruptible. Jupyter's bash kernel keeps its variables
  on an interrupt. Decision 153 stops the clock while a Python block waits for a person; a shell block with its
  input line open is waiting for one too.
- Repro:
  ```
  open Shell.md 6; C run run-code-block; sleep 1          # A=5
  open Shell.md 34; C run run-code-block; sleep 2; C press Mod+Shift+Enter; sleep 2; bar 'sleep 20'
  open Shell.md 16; C run run-code-block; sleep 2; bar 'A still'      # "A still "
  open Shell.md 11; C run run-code-block; sleep 33; bar 'read -r line'
  ```
- Source: `src/shared/code-kernels.ts:344-365` (the shell driver traps no SIGINT, so the non-interactive shell exits
  with its block) and `:427-438`; `src/main/code-session.ts:646-652` then ends the session; `:578-584` clears the
  timer only for Python's `input` phase, not the shells' `listening` one.

### 9. A shell notebook block's input line does not take the keys, so the answer is typed into the code
- Severity: medium
- Stone: running `read -r line` shows the input line, but focus stays in the note: typing `hello` made the code
  `helloread -r line`. A Python notebook's first `input()` takes the keys (decision 155).
- Expected: the second audit's run 7, fixed for Python by 155: what a person types for a waiting program goes to it.
  Decision 516 shows the line for the whole run, since a shell does not say when it reads; then the line could take
  the keys when it opens, as VS Code's terminal does when a task runs.
- Repro: `open Shell.md 11; C run run-code-block; sleep 1.5; C eval 'document.activeElement.className'` →
  `cm-content`; `C type hello; C doc | grep -o 'helloread[^\\]*'`.
- Source: `src/renderer/src/editor/run-input.ts:60-61` focuses only for a question (`input === 'asked'`); a shell
  block is `listening` (`run-code.ts:289`).

### 10. Outputs move to other blocks when a block is added above on disk
- Severity: medium
- Stone: with Python.md's first two blocks run, a block added at the top from outside Stone (a sync, `git pull`) shows
  the first block's `hello`, and the `x = 41` block shows none.
- Expected: decision 154, "a block added or deleted above another leaves that one's output where it is, and a new
  block starts with none"; a change from disk is a change like any other (decision 131).
- Repro:
  ```
  open Python.md 6; C run run-code-block; open Python.md 11; C run run-code-block; sleep 2
  python3 -c "p='$A/vault/Python.md'; t=open(p).read(); open(p,'w').write(t.replace('# Python\n','# Python\n\n\`\`\`python\nprint(\"inserted outside\")\n\`\`\`\n',1))"
  sleep 2; bar 'inserted outside'; bar 'x = 41'     # "hello" on the new block; none on x = 41
  ```
- Source: `src/renderer/src/editor/fence-ids.ts:57-66` carries ids by where a line starts; the reload's change keeps
  the old opening fence line in place and inserts the rest after it, so the old block's id stays with the new one.

### 11. Shell input and an interrupted traceback run into the line before them
- Severity: medium
- Stone: `for i in 1 2 3; do echo "line $i"; done; cat` with `alpha`, `beta` typed and Ctrl+D shows `line 3alpha`, a
  blank line, `alphabeta`, a blank line, `beta`. Stopping Python's tick loop shows `tick 5Traceback (most recent call
  last):`. The program printed each line whole.
- Expected: the output as the program wrote it, each typed line on its own line, as a block run on its own shows it
  (`Values:`, `ten`, `got ten`).
- Repro: `open Shell.md 38; C run run-code-block; C click 'css=.cm-run__stdin'; C type 'alpha\nbeta\n'; C press
  Ctrl+D; sleep 1.5; bar 'for i in 1 2 3'`; `open Python.md 21; C press Mod+Shift+Enter; sleep 2.2; C press
  Mod+Shift+Enter; sleep 1.5; bar 'import time'`.
- Source: the run bar's DOM, `<span stdout>line 3</span><span in>alpha\n</span><span stdout>\nalpha</span>` and
  `…tick 5</span><span err>Traceback…</span><span stdout>\n</span>`: a stdout piece's last newline is held back until
  the next stdout piece, so typed lines and stderr land before it.

### 12. "Show links to and from this note" shows only the links to it (low)
The Links panel lists linked and unlinked mentions; nothing lists what the note links out to, as Obsidian's Outgoing
links does. Repro: `open Projects/Plan.md 0; C run show-links; C snapshot | grep -A20 'text "Links"'` (no Welcome or
Ideas, which Plan links to). Source: `src/renderer/src/panel-commands.ts:14`; `components/SidePanels.tsx:300-330`.

### 13. Move to… says the folder as typed, not as it is named (low)
Moving to `archive` puts the note in `Archive` (decision 435) but says "Moved to archive."; `projects/DEEP` says
"Moved to projects/DEEP." for Projects/Deep. Repro: `C click 'css=[role=treeitem] >> text=Welcome' --right;
C click 'text=Move to…'; C type archive; C press Enter`. A refused move likewise names the typed or the moved file's
case: `"Ideas.md" already exists there.` beside `ideas.md`.

### 14. Search rows squeeze runs of spaces and drop indentation (low)
A query of two spaces (decision 496) lists `Two spaces here and three.` with single spaces, each match one thin mark;
Python.md's indented lines are listed twice each with nothing marked, since the leading spaces are not shown.
VS Code keeps whitespace in its rows. Repro: `C run search; S '  '; C shot`. Source: `.hit__text` is
`white-space: nowrap`.

### 15. An invalid regular expression reads as "Nothing found" (low)
With regex on, `talo(` shows "0 matches in 0 notes", "Nothing found" and the operator tips, never that the pattern
does not compile; VS Code says so under the field. Repro: `C run search; C click 'label=Regular expression';
S 'talo('`. Source: `src/main/vault/search-pattern.ts:33-39`.

### 16. Stopping a Python notebook block at `input()` shows Stone's driver in the traceback (low)
`Name? Traceback …`, then `File "/var/folders/…/stone-session.py", line 21, in readline`,
`answer = json.loads(protocol.readline() or "null")`, `KeyboardInterrupt`: decision 169 starts tracebacks at the
block's own frames, and the traceback runs into the prompt. Repro: `open Python.md 15; C run run-code-block; sleep
1.5; C press Escape; open Python.md 15; C press Mod+Shift+Enter; sleep 1.5; bar 'name = input' 1500`.

### 17. The `require` given to a JavaScript block shows in its errors, and breaks two forms (low)
Decision 515 puts `import { createRequire as stoneCreateRequire } …; const require = …;` before line 1 "so every line
and every line number an error names stays where the reader sees it". An error on line 1 prints that injected text
as the block's line, with the caret and the column (`main.mjs:1:148`) shifted 120 characters. A block that starts
`#!/usr/bin/env node` and uses `require` fails with `SyntaxError: Invalid or unexpected token`; one with
`import * as require from 'node:path'` fails with "Identifier 'require' has already been declared", though 515 says
a block importing the name is left as written. Repro: `open Snippets.md 26` (then 30, 35); `C run run-code-block;
sleep 2.5; bar undefinedFn 900`. Source: `src/shared/js-require.ts:12-16` (no `import * as`), `:18-21`.

### 18. No key opens a right-click menu: the branch item's or a tree row's (low)
Shift+F10 on the focused branch item, or on a selected tree row, does nothing; VS Code opens the context menu with
Shift+F10 everywhere. "Stop showing Git for this vault" is in the palette, so nothing is out of reach, but the
branch item's menu (decision 517) is mouse-only. Repro: `C dialogs --answer 0; C run allow-git; C eval
'document.querySelector(".status-bar__git").focus()'; C press Shift+F10; C snapshot | grep menu` (nothing).

Working as promised: renames and moves rewriting links by name, path, heading, alias and markdown link, `%20` for
spaces, and a moved note's own relative links to notes; a note or folder renamed by case alone; names in Cyrillic,
Japanese and NFD renamed with their links; copies numbered `copy 2`, `copy 3`, and a copy of a copy; a new note
named like another in another case refused; dot names and `:` refused; Move to… into a folder typed in another case,
and onto a name taken in another case refused; the trash showing each note's folder, restoring beside a note that
took its name (`café 2`), and asking before Empty trash; outside edits shown in an open note, and a conflict copy
when typing and an outside write meet; notes written outside found by search at once; `-word` by case and whole
word, in the rows, the count and Replace all; `"-toast"` in quotes; a query of spaces counting every double space;
searches inside words (`talo`, `c++`); regex groups in the replace preview; Replace all flushing typing first, and its
Undo; `#Home` and `#home` listed and renamed as one with the nested tag; quick open by name and `:line`; the Links
panel's counts and its Link button; Python and JavaScript notebooks, re-running a `const`, input in Python with
focus, Run all waiting for an answer and dropping the blocks after a stop; `require` in a block run on its own;
bash and zsh `read` through the input line, a `while read` pipe, Ctrl+D; Restart; the Git item on `main` and on a
detached HEAD, "Stop showing Git for this vault" from the palette and the branch item's right-click menu, said
once when Git is already off, and a cancelled "Show Git" leaving it off.
