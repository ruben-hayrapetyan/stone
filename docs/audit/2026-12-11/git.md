# Stone usability audit: Git, comparing versions, version history and conflicts (vs VS Code)

The branch in the status bar and the Git permission; the gutter's marks and their peek; Compare with the last
commit, a version, another note and a conflict copy; the Versions panel and Restore; save conflicts; outside
changes; branch switches; renames and deletions outside Stone; large notes; CRLF notes. Decisions read first: 98,
99, 122, 129 to 132, 136 to 138. Audited 2026-12-11, headless through `stone-ctl`.

`fixtures/git-vault.sh <dir>` builds a repository on `main` (and `feature`) holding `Welcome.md` (headings, a
list), `Ideas.md` (frontmatter), `Projects/Plan.md` (different on `feature`), `Crlf.md` (CRLF, committed so),
`Blocks.md` (a code block, a table, a quote, a math block), `OnlyMain.md` (removed on `feature`), `Long.md` (5,002
lines) and an untracked `Untracked.md`. Also used: a vault with no Git, a vault that is a subfolder of a
repository, an empty `.git` folder, and a bare remote for ahead/behind.

```sh
cd /Users/rubenhayrapetyan/Downloads/Code/stone
A=<audit>; export STONE_CTL_DIR=$A/session
C(){ node scripts/stone-ctl.mjs "$@"; }
V=$A/fresh; bash docs/audit/2026-12-11/fixtures/git-vault.sh $V
C launch --fresh --no-build --vault $V
C dialogs --answer 0; C run allow-git      # "Allow Git" is button 0
```

Counts: 2 high, 12 medium, 7 low.

---

### 1. Typing held while a note is "Deleted on disk" is lost when the file comes back
- Severity: high
- Stone: with `OnlyMain.md` open, `git checkout feature` removes it and "Deleted on disk" shows (decision 132).
  Typing then is held, as intended. `git checkout main` brings the file back: the banner goes, but the header says
  "Saving" and the tab "unsaved" for good. Nothing is ever written, not even on quit. The same when the typing
  comes just before the switch and the deletion is noticed before the 0.9 s save.
- Expected: decision 132, the deleted note "holds its autosave until asked"; `deleted-notes.ts` says the mark goes
  when the file comes back. Then the held typing should be saved, or kept as a conflict if the file came back
  different. VS Code keeps the editor dirty and asks on close or quit.
- Repro:
  ```
  C click "css=.sidebar >> text=OnlyMain"
  (cd $V && git checkout -q feature); sleep 2      # Deleted on disk
  C select 43; C type " HELD"
  (cd $V && git checkout -q main); sleep 3
  C doc | sed -n 2,3p                              # dirty: true, has HELD
  sleep 10; tail -1 $V/OnlyMain.md                 # no HELD
  C quit; tail -1 $V/OnlyMain.md                   # still no HELD: lost
  ```
- Source: `src/renderer/src/deleted-notes.ts:51-53` `noteBackOnDisk` only clears `deletedOnDisk`; the save that ran
  while the mark was set returned early (`store.ts:436`) and nothing queues it again, so `flushSaves` at quit has
  nothing to write.

### 2. CRLF notes: every line of an unchanged note is marked, and Revert duplicates the note
- Severity: high
- Stone: `Crlf.md` is unchanged (`git status` clean), but the gutter marks line 1 changed and 3 to 5 added. Revert in
  the line-1 peek replaced it with all four old lines, so the note held its text twice, saved at once in LF.
- Expected: no marks on an unchanged CRLF file; revert puts back exactly the old lines.
- Repro:
  ```
  C click "css=.sidebar >> text=Crlf"
  C eval 'JSON.stringify([...document.querySelectorAll(".cm-git-mark")].map(m=>[m.dataset.kind,m.dataset.line]))'
  C eval 'document.querySelector(".cm-git-mark[data-line=\"1\"]").dispatchEvent(new MouseEvent("mousedown",{bubbles:true}))'
  C click "css=.cm-git-peek >> text=Revert"; sleep 1.5; (cd $V && git diff --stat)
  ```
- Source: the editor's text uses `\n`, `git show` keeps `\r\n` (`editor/git-marks.ts:238`, diffed at `:165`);
  `splitLines` splits on `\n` only (`shared/line-changes.ts:24-26`), so every committed line ends in `\r`.

### 3. One keystroke in a CRLF note rewrites every line ending to LF
- Severity: medium
- Stone: one character typed in `Crlf.md` saves the whole file in LF; `git diff --stat` shows 5 insertions, 4 deletions.
- Expected: VS Code keeps CRLF when saving, and shows it in the status bar.
- Repro: `C click "css=.sidebar >> text=Crlf"; C click "text=Line two with CRLF."; C press End; C type "X"; sleep 2;
  od -c $V/Crlf.md | head -3`.
- Source: each edit hands back `update.state.doc.toString()`, which is LF (the update listener in `editor/Editor.tsx`).

### 4. An outside change to an open CRLF note adds a blank last line, saved with the next key
- Severity: medium
- Repro:
  ```
  (cd $V && git checkout -q -- Crlf.md); C click "css=.sidebar >> text=Crlf"
  printf '# Windows note\r\n\r\nLine one changed outside.\r\nLine two with CRLF.\r\n' > $V/Crlf.md; sleep 2.5
  C eval 'document.querySelectorAll(".cm-content .cm-line").length'   # 6, not 5
  ```
- Source: `mirrorChange` (`editor/store-sync.ts:26`, called at `Editor.tsx:894`) compares the LF editor text with the
  CRLF store text; the inserted text ends in a lone `\r`, which CodeMirror turns into a line break.

### 5. `.stone/` and `.trash/` are untracked folders inside the repository, so `git add -A` commits them
- Severity: medium (no decision covers it)
- Stone: `.stone/snapshots` and `.stone/backups` hold full copies of earlier text (2.7 MB after a few edits to
  `Long.md`); `.trash/` holds trashed notes. Nothing ignores them.
- Expected: VS Code keeps local history in its own user-data folder.
- Source: `src/main/vault/fs.ts:227` (snapshots) and `:330` (backups).

### 6. With a note in two splits, Compare opens in the other split
- Severity: medium
- Stone: caret in the right split, "Compare with the last commit" draws its bar and diff in the left. The Versions
  panel's Compare and "Compare with another note…" choose the same way.
- Source: `editorFor` returns the first connected view (`editor/insert.ts:60-63`); callers `git-commands.ts:10`,
  `components/VersionsPanel.tsx:59`, `compare-commands.ts:39,48`.

### 7. A change mark beside a heading can't be clicked; the click folds the section
- Severity: medium
- Stone: the heading's "Collapse section" button sits on the mark; with the caret on the line, the shown `##` covers it.
- Expected: decision 98, "A click shows the old lines".
- Source: the mark is a widget in the margin (`editor/git-marks.ts:82`), where the fold button also sits.

### 8. No change marks inside tables, math blocks or the frontmatter
- Severity: medium
- Repro:
  ```
  sed -i '' -e 's/^y = 2$/y = 3/' -e 's/^| b    | 2     |$/| b    | 9     |/' -e 's/^> A quote line.$/> A quote line changed./' -e 's/^E = mc^2$/E = mc^3/' $V/Blocks.md
  C click "css=.sidebar >> text=Blocks"; sleep 2
  C eval 'JSON.stringify([...document.querySelectorAll(".cm-git-mark")].map(m=>m.dataset.line))'   # 7 and 16 only
  ```
- Source: tables, math and the properties block are block replace widgets (`editor/live-preview.ts:647,665,1418`)
  that swallow the marks' line widgets.

### 9. The comparison hides the same changes
- Severity: medium
- Stone: on that `Blocks.md`, "3 changes" for 4, and one Revert; the table row, quote and math line show neither old
  text nor Revert.
- Expected: decision 99, the old text "in red where it was" and "a Revert on each change".
- Source: `unifiedMergeView` (`editor/compare.ts:31`) draws deleted chunks as widgets inside the replaced ranges.

### 10. Once the note is scrolled, the sticky heading covers the compare bar
- Severity: medium
- Stone: in `Long.md` the sticky "Long note" row sits over Done, ↑ and ↓.
- Expected: decision 99, the bar is "held in view".
- Repro: `C click "css=.sidebar >> text=Long"; C select 200000; C type "Q"; C run compare-with-last-commit; sleep 1; C click label="Next change"`.
- Source: `.sticky-scroll { z-index: 3 }` (`styles/editor.css:1446-1451`) over the compare panel (`compare.ts:33`).

### 11. Typing while comparing a long note costs about 135 ms a key
- Severity: medium
- Stone: with `Long.md` shuffled and the comparison open, five keys gave long tasks of 131 to 141 ms; without it,
  typing was fast. Decisions 137 and 138 moved only the gutter's diff off the keystroke.
- Source: `editor/compare.ts:31`.

### 12. Renaming a note in Stone loses its version history
- Severity: medium
- Repro: `C click "css=.sidebar >> text=Plan"; C select 20; C type " edit"; sleep 2; C click label=Versions;
  C call renameNote '"Projects/Plan.md"' '"Roadmap"'; sleep 2; C snapshot | grep -n "earlier"`.
- Source: versions are keyed by a hash of the path (`src/main/vault/fs.ts:217-219`); `renameNote`
  (`vault/store.ts:971`) doesn't move them.

### 13. The gutter peek ignores Escape, clicks elsewhere and caret moves, and covers the lines below
- Severity: medium
- Source: `editor/git-marks.ts:57-62` closes the peek only on a document change or its own effect.

### 14. A branch switch right after typing writes the old branch's text into the new branch
- Severity: medium (may be intended by decisions 122 and 131)
- Stone: typing in Plan and `git checkout feature` within 0.9 s writes main's Plan plus the typing over feature's,
  feature's own text becomes an untracked conflict copy. For `OnlyMain.md` either finding 1, or the save recreates
  the file untracked and `git checkout main` refuses.

### 15. The gutter and the comparison count different diffs (low) — `@shared/line-changes` against `@codemirror/merge`.
### 16. "Compare with the last commit" asks to allow Git, then does nothing until run again (low) — `git-commands.ts:14`.
### 17. When git fails (an empty `.git`), the branch item is an empty zero-width button with no message (low) — `src/main/git.ts:39-41`, `StatusBar.tsx:97`.
### 18. Git commands do nothing, silently, in a vault without Git or when already allowed; nothing turns Git off (low).
### 19. The conflict toast's Compare does nothing when the copy is gone, and "This note" doesn't name the note (low) — `compare-commands.ts:56-60`.
### 20. Git conflict markers render as markdown (`>>>>>>> origin/main` as a quote), hiding the conflict (low).
### 21. Versions panel: "0.0 kB", "KEPT" unexplained (first audit #20), "1 earlier versions", two date formats, Restore wrapping (low) — `VersionsPanel.tsx:43-45, 84, 100`.

Checked and fine: the branch with ahead/behind and its tip, a detached HEAD, a checkout outside Stone updating the
label; marks on plain text, lists, quotes, code, a Unicode name, a vault inside a repository; no marks on an
untracked note; peek Revert for removed, changed and added lines as one undo; a terminal commit clearing marks;
outside changes reloading the open note and tabs behind it; save conflicts and their Compare; Restore keeping the
current text as a version; "Deleted on disk" clearing when the file returns with nothing typed.
