# Stone usability audit: long sessions and large vaults (vs VS Code and Obsidian)

Audited 2026-12-14 against the working tree (86907b3, the existing build, `--no-build`), headless through `stone-ctl`, on
a 16-core Mac with 64 GB whose load average stood at 7 to 10 from other work throughout. Times are taken in the page
(`performance.now()`, a paint counted after two animation frames) or from the shell; memory is resident size from `ps`.

Fixture vaults, made by `<audit>/make-vaults.py`:
- `big`: 5,003 notes. 5,000 are `Area 00` to `Area 19`, each with `Topic 0` to `Topic 9`, 25 notes a folder
  (`Area 00/Topic 0/Note 0000.md` …); each has frontmatter (`status`, `priority`, `tags:` two of ten, `aliases: [N<n>]`),
  a paragraph, four `[[Note nnnn]]` links to random notes, an inline tag, one open and one done task. `Large/Huge-20k.md`
  (20,000 lines, 1.9 MB) and `Large/Huge-60k.md` (60,903 lines, 5.7 MB) have a `## Section` every 200 lines and a
  `[[Note nnnn]]` on every line, so each links every note; `Large/Wide.md` is one 2 MB paragraph.
- `vault`: `Notes/N00.md` to `N59.md`, 300 lines each, and `Home.md`.
- `make-vaults.py shapes DIR` adds `Shapes/`: `Plain-1k`, `Plain-5k`, `Plain-60k` (lines with no blank line between,
  one paragraph each), `Para-5k` (the same lines in paragraphs of five) and `List-5k` (a bulleted list).

```
cd /Users/rubenhayrapetyan/Downloads/Code/stone
A=<audit>; export STONE_CTL_DIR=$A/session
C="node scripts/stone-ctl.mjs"
python3 -I $A/make-vaults.py big $A/big; python3 -I $A/make-vaults.py small $A/vault
$C launch --fresh --no-build --vault $A/big
# Inside `eval`, the store is driven and timed from the page itself:
#   I=(n,...a)=>window.__stoneControl.invoke(n,a);  I('call','openNote',[path,opts]); I('run',id,''); I('state',[keys])
```
Helpers in `<audit>`: `c` is `$C` with `STONE_CTL_DIR` set. `burst.py VAULT add|edit|rename|delete|rmburst N` and
`burst.py VAULT checkout 0 BRANCH` change files outside Stone at once, as a sync or `git checkout` does.
`watch_burst.py VAULT ACTION N SECONDS [BRANCH]` runs one and then asks the page once a second for its note count and
uptime, printing how long each answer took (an uptime that starts again means the page reloaded). `mem.sh` and `cpu.sh`
print the resident memory and CPU seconds of this session's main and renderer processes (read only). `keytime.js` then
`keyread.js` record the keydowns over 16 ms (a `PerformanceObserver` of `event` entries); `dispatch-time.js` sends eight
one-letter edits straight to the focused editor and times each, and the paint after it; `search-time.js` times vault
searches until their summary stops changing.

Counts: 4 high, 8 medium, 3 low.

---

### 1. A burst of outside changes stops a 5,000-note window for tens of seconds, and 500 at once crash it
- Severity: high
- Stone: in `big`, notes changed by another program at once, as a sync, an unzip or a branch switch changes them. One
  edited note: no delay. 10: the page answered nothing for 1.1 s. 50: 6.1 s, the renderer growing from 483 to 1,122 MB.
  A `git checkout` of a branch with 120 notes edited and 80 deleted, which git did in 0.08 s: two answers of 15.2 s and
  11.5 s, about 27 s without a response, the renderer at 2.8 GB. 250 notes renamed: answers of 46.8 s, 31 s and 5 s,
  the renderer at 3.8 GB, main at 3.0 GB and staying there. 500 notes added: 35 s in which 269 frames took over 100 ms
  (31 s in all, the worst 657 ms); the page logged React's "Maximum update depth exceeded" (#185, thrown from
  `refreshVault`) five times; then the renderer crashed and was reloaded, saying "The window crashed and was reloaded.
  Edits made in the second before may be lost." Main went from 0.4 to 2.0 GB and still held 1.5 GB 40 s later. 500
  edited notes crashed it the same way, and so did 500 added while typing: of six words typed during it, the two before
  the crash were saved, and the four typed as the page reloaded went nowhere (focus was on the page body). Three crashes
  in three runs of 500. The same 500 notes added to the 61-note `vault` held the page 1.5 s.
  Once it settled, what it showed was right: the tree, quick open and the search found the 500 new notes and the
  appended words, no renamed or deleted note was left behind, and Note 0001's Links panel counted 522 linked mentions.
- Expected: VS Code and Obsidian take a branch switch or a sync of hundreds of files in a vault this size in a second or
  two, and never lose the window. The watcher's own comment says "Sync engines rewrite files in bursts, so every path is
  debounced"; the debouncing is per file, so a burst of 500 files is still 500 updates.
- Repro:
  ```
  python3 -I $A/watch_burst.py $A/big edit 10 5          # one answer ~1,100 ms
  python3 -I $A/watch_burst.py $A/big edit 50 12         # one answer ~6,100 ms; mem.sh: renderer ~1.1 GB
  $C run show-links; $C call openNote '"Area 00/Topic 0/Note 0001.md"'
  python3 -I $A/watch_burst.py $A/big add 500 60         # no answer for ~35 s, then up= starts again
  $C state toasts; $C logs | grep -c 'React error #185'; $A/mem.sh
  # typing through it, on a fresh big vault:
  $C call openNote '"Area 05/Topic 0/Note 1250.md"'; $C select 300
  python3 -I $A/burst.py $A/big add 500; for i in 1 2 3 4 5 6; do $C type "DURING$i "; done
  grep -o 'DURING[0-9]' "$A/big/Area 05/Topic 0/Note 1250.md"      # DURING1 DURING2
  # a branch switch: in $A/big, git init, commit, `git checkout -b other`, burst.py edit 120 and delete 80, commit,
  # `git checkout main`, then
  python3 -I $A/watch_burst.py $A/big checkout 0 30 other
  ```
- Source: every `note-changed` and `note-removed` runs `refreshVault()` (`store.ts:843`): nine IPC calls that bring the
  whole vault back, 5.2 MB of notes and 2.6 MB of tasks here, 129 ms each, so 500 events fetch about 3.9 GB. In main each
  changed file's `reloadFile` rebuilds every note's backlinks (`rebuildBacklinks`). With the Links panel open, each new
  `backlinks` array makes it read every backlinking note again (`SidePanels.tsx:221`).

### 2. Renaming a folder of 250 notes freezes a 5,000-note window for a minute and crashes it
- Severity: high
- Stone: in `big` (5,503 notes, with finding 1's `Burst/` left in), renaming `Area 07` (250 notes, F2 in the tree or
  `renameFolder`): the page answered nothing for 41.3 s, then 23.2 s, then the renderer crashed ("Target crashed") and
  was reloaded with the crash notice. The folder was renamed on disk and listed under its new name after the reload. A
  folder of 25 notes (`Area 08/Topic 0`) took 9.2 s, the page silent for 4.7 s and then 2.4 s.
- Expected: VS Code renames a folder of 250 files at once, and Obsidian renames it and updates links in place; neither
  loses the window. Decision 126 made a move's reindex safe against the watcher, not fast.
- Repro:
  ```
  $C call renameFolder '"Area 08/Topic 0"' '"Topic 0 renamed"'      # 9.2 s; ping the page meanwhile (watch_burst.py's PING)
  $C call renameFolder '"Area 07"' '"Area 07 renamed"'              # "Target crashed"
  $C state toasts                                                     # "The window crashed and was reloaded. …"
  ```
- Source: `movePath` (`main/vault/store.ts:1390`) re-reads every note (`await this.reindex()`) before it answers, and the
  watcher reports the 250 removals and 250 additions one by one, each a whole `refreshVault` (finding 1).

### 3. Moving or renaming one note takes 3.5 to 4.7 s in a 5,000-note vault, and typing meanwhile splits the note
- Severity: high
- Stone: in `big` (5,503 notes), moving `Area 09/Topic 0/Note 2250.md` to `Area 09/Topic 1` took 3,528 ms; renaming it
  took 4,671 ms. Typing into a note just after starting its move (as after dragging it in the tree): "Moved to Area
  09/Topic 2.", the tab shows the moved note without the typing, and the old path `Area 09/Topic 0/Note 2251.md` is back,
  holding the whole note and the typing; both are listed. Typing just after starting a rename left three files: `Note
  2252.md` back again with "TYPEDDURINGREN", `Renamed 2252.md` with "TYPEDDURINGRENA", and `Renamed 2252 (conflict
  2026-12-14T22-48-13).md`, with the toast "“Renamed 2252” was changed outside Stone while you were editing it", though
  nothing outside Stone touched it. The words typed, "TYPEDDURINGRENAME", are whole in none of them.
- Expected: the first audit's fix-first 2 (cf5d6c5) and decision 14: the tab follows a move, and typing never makes the
  old file again. VS Code and Obsidian rename and move one file at once.
- Repro:
  ```
  $C call openNote '"Area 09/Topic 0/Note 2251.md"' '{"newTab":true}'; $C select 300
  $C eval "window.__stoneControl.invoke('call',['moveNote',['Area 09/Topic 0/Note 2251.md','Area 09/Topic 2']]); 1"
  $C type 'TYPEDDURINGMOVE1 '; $C type 'TYPEDDURINGMOVE2 '        # wait 6 s
  grep -l TYPEDDURINGMOVE -r "$A/big/Area 09"                     # only Topic 0/Note 2251.md, the old path
  # the same with renameNote '"Area 09/Topic 0/Note 2252.md"' '"Renamed 2252"'; ls "$A/big/Area 09/Topic 0" | grep 2252
  ```
- Source: `moveNote` goes through `movePath`, which re-reads the whole vault before it answers (finding 2); `renameNote`
  rewrites links, walks the vault for boards and rebuilds backlinks first (not broken down). Tabs follow the move only
  once it answers (`movedOnDisk`), so a save made in those seconds goes to the old path.

### 4. Typing during a vault switch is saved into the new vault, and lost from its note
- Severity: high
- Stone: switching a window from `vault` to `big` takes 3.3 to 4.3 s (eight rounds), while the old vault stays on screen,
  "Saved", editable, with nothing to say a switch is under way. Typing in `Notes/N05.md` in that time: after the reload,
  `big/Notes/N05.md` exists, a copy of the whole note with the typing in it, and `vault/Notes/N05.md` never got the
  typing. The new vault's `git status` shows `?? Notes/`.
- Expected: the first audit's fix-first 1 (af61ec8) flushes saves before the switch so an edit never lands in the other
  vault; typed after the flush, it still does. VS Code replaces the window as soon as a folder is opened.
- Repro:
  ```
  $C launch --fresh --no-build --vault $A/vault
  $C call openNote '"Notes/N05.md"'; $C select 200
  $C eval "window.__stoneControl.invoke('call',['openVault',['$A/big']]); 1"
  $C type 'TYPEDDURINGSWITCH '                                     # wait 6 s
  grep -rl TYPEDDURINGSWITCH $A/big $A/vault                       # only $A/big/Notes/N05.md
  ```
- Source: `vault:open` (`ipc.ts:444`) flushes the window's saves, then `vault.open` points the window's vault at the new
  folder and reads every note in it before the page reloads; a save sent meanwhile is written under its path there.

### 5. An open tab loses its undo history, caret and scroll after 24 other notes have been shown
- Severity: medium
- Stone: in `vault`, open `Notes/N00.md`, type "TYPEDHERE " on line 9 and scroll the page to 3000; open N01 to N25,
  each in a tab of its own; Ctrl+1 back to N00, whose tab never closed: the page is at 0, the caret on line 3, and ⌘Z
  does nothing ("TYPEDHERE" stays). With five other tabs instead of 25, N40 came back at 2863 with the caret on line 9
  and ⌘Z took the typing out. Only the tab on screen has an editor, so in a window with 30 or 60 tabs, going through them
  is enough.
- Expected: decision 611: "only a tab still open, or Back and Forward, comes back where it was". VS Code keeps each open
  editor's undo stack and view state for as long as the tab is open, however many there are.
- Repro:
  ```
  $C launch --fresh --no-build --vault $A/vault
  $C call openNote '"Notes/N00.md"' '{"keep":true}'; $C select 500; $C type 'TYPEDHERE '
  $C eval "document.querySelector('.note__scroll').scrollTop=3000"
  for i in $(seq -w 1 25); do $C call openNote "\"Notes/N$i.md\"" '{"newTab":true}'; done
  $C press Ctrl+1; $C eval "document.querySelector('.note__scroll').scrollTop"     # 0
  $C press Mod+z; $C doc | grep -c TYPEDHERE                                        # 1
  ```
- Source: `Editor.tsx:348`, `MAX_REMEMBERED = 24`: `rememberDoc` drops the least recently closed editor's state, open
  tab or not.

### 6. The vault search stops at 200 notes without saying so, and its count reads as the total
- Severity: medium
- Stone: in `big`, "lantern" says "47756 matches in 200 notes"; 4,866 notes hold it, 64,498 times. `tag:alpha` says
  "200 notes"; 1,009 notes carry the tag. "Show notes tagged…" with #work, which its own list counts as 1,820 notes,
  opens the search on `tag:work`: "200 notes". Nothing says there are more, or how to see them.
- Expected: VS Code says when a search stops short ("The result set only contains a subset of all matches. Be more
  specific…"); Stone's own tree filter says "100 of 1043 notes shown. Type more to narrow them down." Obsidian lists every
  match.
- Repro:
  ```
  $C run search; $C type lantern; $C eval "document.querySelector('.searchview').innerText.split('\n')[4]"
  grep -rli lantern $A/big | wc -l                                  # 4866
  $C run show-tag; $C type work; $C press Enter                     # "200 notes"
  ```
- Source: `store.ts:1732` asks for `limit: 200`; `searchSummary` (`lib/search-summary.ts`) counts only the hits it got.

### 7. Each autosave in a 5,000-note vault costs most of a second of the main process, and blocks it twice for 280 ms
- Severity: medium
- Stone: five autosaves of a 117-word note in `big` (a word typed, then 2.5 s each) took 4.25 s of main's CPU and 3.0 s
  of the renderer's; in `vault`, 0.61 s and 1.1 s. Each save is reported twice (two `note-changed` events), and 300 ms
  after each the Problems count is worked out again over every note, 275 to 285 ms of synchronous work in main. Probing
  main every 20 ms after one autosave, two answers took 275 and 278 ms (median 1 ms): a quick open, a search or a note
  opened at that moment waits that long, after every pause in typing.
- Expected: VS Code's save in a large workspace costs only that file; Obsidian updates its cache for the one file saved.
- Repro:
  ```
  $C call openNote '"Area 06/Topic 0/Note 1500.md"'; $C select 300
  $A/cpu.sh; for i in 1 2 3 4 5; do $C type "word$i "; node -e "setTimeout(()=>{},2500)"; done; $A/cpu.sh
  $C eval "(async()=>{const a=performance.now(); await stone.notes.problems([]); return performance.now()-a})()"  # ~280
  ```
- Source: `saveNote` calls `reloadFile` and the watcher calls it again; each rebuilds every backlink and sends a
  `note-changed`, and each `note-changed` runs `refreshVault` (7.8 MB) and, debounced 300 ms, `problems()`
  (`problems-state.ts:76`), which scans every note's text.

### 8. Opening a note reads every note in the vault, and the Links panel shows the last note's links meanwhile
- Severity: medium
- Stone: in `big`, the `openNote` action takes 517 to 587 ms (25 ms in `vault`), of which `notes.mentions` is 506 to 555
  ms and `notes.backlinks` 0 to 2 ms. The note shows at once, but with the Links panel open it keeps the previous note's
  list: opening Note 0002 from Note 0001 left "22 linked mentions" (Note 0001's) for 644 ms before "7"; 672 and 673 ms
  for the next two. The scan runs with the panel closed too: 15 notes opened in quick succession finished their scans 2.6
  s later.
- Expected: Obsidian looks for unlinked mentions only when that section is opened, and the linked mentions of the note in
  front show with it.
- Repro:
  ```
  $C run show-links; $C call openNote '"Area 00/Topic 0/Note 0001.md"'
  $C eval "(async()=>{const a=performance.now(); await stone.notes.mentions('Area 00/Topic 0/Note 0021.md'); return performance.now()-a})()"
  $C call openNote '"Area 00/Topic 0/Note 0002.md"'; $C snapshot | grep 'linked mentions'   # still 22 for ~0.65 s
  ```
- Source: `openNote` (`store.ts:1029`) waits for `Promise.all([backlinks, mentions])` before setting either;
  `unlinkedMentions` (`main/vault/store.ts:682`) reads each note's file from disk until it has found 40, though
  `contents` already holds every note's text.

### 9. A 5,000-note vault shows nothing for 4.5 s at launch, and every launch and switch reads every note again
- Severity: medium
- Stone: `launch` took 4.5 to 4.6 s on `big` and 1.0 to 1.1 s on `vault`; switching a window to `big` took 3.3 to 4.3 s.
  At launch the window is not shown until the whole vault has been read, parsed and indexed; on a switch the old vault
  stays on screen, live, for that time (finding 4), with no progress shown. No index is kept between launches (code),
  so each launch and each switch reads every note again; two launches on `big` took 4.5 and 4.6 s.
- Expected: VS Code shows its window at once and indexes behind it; Obsidian shows the vault at once from its cached
  index and reads only files changed since. At this rate a 20,000-note vault would show nothing for about 15 s.
- Repro:
  ```
  time $C launch --fresh --no-build --vault $A/big        # ~4.5 s
  time $C launch --fresh --no-build --vault $A/vault      # ~1.1 s (after $C quit)
  time $C call openVault "\"$A/big\""                     # ~4 s, from $A/vault
  ```
- Source: `createWindow` (`index.ts:220`) awaits `winVault.open` before loading the page; `open` runs `reindex`, which
  reads every file into MiniSearch.

### 10. A keystroke in a long paragraph costs time in proportion to it: 136 ms at 5,000 lines, 1.5 s at 60,000
- Severity: medium
- Stone: lines with no blank line between them (a pasted log, a transcript, data) are one paragraph. Typing in the middle
  of `Shapes/Plain-5k.md`: keydowns of 136 ms median (152 max), each edit 74 to 115 ms in the editor alone.
  `Plain-60k.md`: 1,464 ms a keystroke (1,568 max), the window answering nothing between keys. `Plain-1k.md`: 9 to 10 ms.
  The same 5,000 lines in paragraphs of five (`Para-5k`) take 3 to 4 ms, and as a list (`List-5k`) 4 ms.
- Expected: decision 128 brought a keystroke in a 5,000-line note to 3.6 ms; the cost should not depend on where the blank
  lines fall. VS Code, which edits the same file as plain lines, has no such cost.
- Repro:
  ```
  python3 -I $A/make-vaults.py shapes $A/vault; $C launch --fresh --no-build --vault $A/vault
  $C call openNote '"Shapes/Plain-5k.md"'; $C select 150000
  $C eval "$(cat $A/keytime.js)"; $C type abcdefghij; $C eval "$(cat $A/keyread.js)"     # median ~136
  $C eval "$(cat $A/dispatch-time.js)"                                                     # dispatchMs 74..115
  # the same with Shapes/Para-5k.md, List-5k.md, Plain-1k.md, Plain-60k.md (select 2000000)
  ```

### 11. A keystroke in a 60,000-line note takes 210 to 320 ms to reach the screen
- Severity: medium
- Stone: in `Large/Huge-60k.md` (sections of 200 lines), keydowns of 216 ms median, up to 424 to 448 ms; in one run the
  editor's own work was 30 ms and the paint came 211 to 217 ms after the key, in a later run 131 ms and 301 to 325 ms.
  `Huge-20k.md`: 80 ms median, 144 max. The same notes copied into the 61-note `vault` gave the same times, so it is the
  note, not the vault. Hiding the status bar (whose word count reads the whole note) changed nothing.
- Expected: decision 128 measured the editor's own work near the end of a 45,718-line note at 11 ms; what the person
  sees is the key reaching the screen. VS Code types in a 5.7 MB file without a delay one can see.
- Repro:
  ```
  $C call openNote '"Large/Huge-60k.md"'; $C select 2000000
  $C eval "$(cat $A/keytime.js)"; $C type abcdefghij; $C eval "$(cat $A/keyread.js)"     # median ~216
  $C eval "$(cat $A/dispatch-time.js)"                                                     # toPaintMs 211..325
  ```

### 12. The local graph takes in the whole vault through any note that links widely, drawn as a white disc
- Severity: medium
- Stone: in `big`, Note 0001's local graph holds 5,002 nodes and 29,993 links, every note in the vault, drawn as one
  solid white disc with the note's dot in it; so does every note's, since each is two steps from `Huge-60k`. Any index
  note (a map of content, a home note) does the same in a real vault. The depth is fixed at 2, with no way to change it.
  The panel itself stays responsive (worst frame 107 ms).
- Expected: Obsidian's local graph starts at depth 1 and has a depth slider; a note's neighbourhood should read as one.
- Repro:
  ```
  $C call openNote '"Area 00/Topic 0/Note 0001.md"'; $C run show-local-graph
  $C eval "(async()=>{const g=await stone.vault.localGraph('Area 00/Topic 0/Note 0001.md',2); return g.nodes.length})()"  # 5002
  $C shot $A/localgraph.png
  ```
- Source: `loadLocalGraph` (`store.ts:872`) asks for `localGraph(relPath, 2)`.

### 13. The start page's "1 min ago" and "Today" stay as they were at the vault's last change (low)
- On a window left with no tab open, the recent notes said "1 min ago" at 22:34:55 and still "1 min ago" at 22:38:19,
  for notes last written at 22:32:47. Past midnight the page's "Today" list and the overdue mark on a task row keep the
  day before until something in the vault changes (code). For windows left open for days, as the user's are, the page
  is wrong most of the time.
- Repro: `$C run close-all-tabs; $C eval "[...document.querySelectorAll('*')].filter(e=>!e.children.length&&/ago$/.test(e.textContent)).map(e=>e.textContent)"`,
  wait five minutes, run the `eval` again.
- Source: `StartPage.tsx:56` works the times out in a `useMemo` on `notes` alone; `today()` there and in `TaskRow.tsx`
  is read only when they render.

### 14. Every note opened stays in memory, whole, for the window's life (low)
- With no tab open, after opening and closing `Huge-60k`, `Huge-20k` and `Wide`, the store held 8 notes' text, 9,712,189
  characters, against 5 and 4,345 before, and the renderer stood at 731 MB against 431. Each such note is also read
  again on every outside change to it (`reloadOpenNote`). The editor states beside them are capped at 24 (finding 5);
  this is not.
- Repro: `$C eval "(async()=>{const d=(await window.__stoneControl.invoke('state',[['docs']])).value.docs; return Object.keys(d).length})()"`
  after opening and closing notes; `$A/mem.sh`.
- Source: `closeTabs` leaves `docs[relPath]`; only a delete removes it (`store.ts:1548`, `deleted-notes.ts:77`).

### 15. A vault switched away from is still watched (low)
- After switching a window from `big` to `vault`, writing `big/.stone/settings.json` still sends the window
  `settings:changed` for `big`, and it reads its settings again. Every vault opened in a session keeps a watcher on its
  folder until Stone quits.
- Repro: `$C call openVault "\"$A/vault\""; $C eval "window.__sc=[]; stone.settings.onChanged(e=>__sc.push(e.vaultPath)); 1"`;
  write `$A/big/.stone/settings.json`; `$C eval __sc` → the `big` path.
- Source: `watchStoneFiles` (`vault-settings.ts:102`) adds a watcher per vault path and nothing closes one.

Checked and working: quick open on 5,003 notes (10 to 18 ms a keystroke, headings across the vault in 25 to 33 ms); the
tree (a folder opened in a click, the filter capped at 100 rows with a message); 60 tabs (25 ms to open each, 13 to 17
ms to switch, all 60 and the tab in front back after a relaunch); 120 notes opened and closed one after another in
`big` (5 to 6 ms to the first paint, the JS heap steady); typing in a small note of `big` (24 to 32 ms a key, nothing
over 50 ms when saving), `[[` completion over 5,000 names (24 ms a key); the vault search's own speed (a rare word in
212 ms, a common one in 490 ms with one 259 ms stall); a database view of 5,003 rows drawn in 81 ms; the tag list; idle
with notes open (0.2 s of CPU a minute in each process); eight vault switches back and forth with main steady at about
500 MB; and, after every burst, the tree, search index, backlinks and open tabs matching the disk with no ghost entries,
an open note's tab following an outside edit and a branch switched back, and a folder of 500 notes deleted outside
leaving no row or search hit behind.
