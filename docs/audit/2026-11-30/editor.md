# Stone editor audit: typing and editing in a note, compared with VS Code

Scope: the CodeMirror editor inside a note: text and code editing, find/replace, live preview, saving, running code.
Build: a0f7c6b, launched with `--no-build`.

Setup used by every repro below:

```sh
SESSION=<audit>/editor-session
ctl() { (cd /Users/rubenhayrapetyan/Downloads/Code/stone && STONE_CTL_DIR=$SESSION node scripts/stone-ctl.mjs "$@"); }
ctl launch --no-build --vault $SESSION/vault --settings '{"codeRunConfirmed": true}'
# sel: print every selection range, and whether multiple selections are allowed
sel() { ctl eval "(()=>{const c=document.querySelector('.cm-content');const v=(c.cmView||c.cmTile).view;return JSON.stringify({ranges:v.state.selection.ranges.map(r=>[r.from,r.to]),multi:v.state.facet(v.state.constructor.allowMultipleSelections)})})()"; }
```

Fixture vault: `$SESSION/vault`. It holds Prose.md (headings, bold/italic/code, a `[link](https://example.com)`,
wikilinks), Lists.md (bullets, nested, ordered, tasks, a table), Code.md (python and js fences), Long.md (403 lines),
Huge.md (5003 lines), Multi.md, Live.md, Wrap.md and Links.md. Refs like `e14` come from the `ctl snapshot` run just
before the command.

Counts: **4 high, 12 medium, 10 low.**

---

## Findings

### 1. Any web address in a note crashes live preview for the whole note
- Severity: high
- Stone: if a note contains a URL anywhere (a bare `https://…` or the target of a normal `[text](https://…)` link),
  the live-preview plugin throws `TypeError: Cannot read properties of undefined (reading 'length') at scan` and
  CodeMirror turns it off. All markup then shows raw: `#` markers, `**bold**`, backticks, and code fences as plain
  ```` ```python ```` lines. Wikilinks lose their styling. Typing a URL into a working note kills the preview
  straight away, and undoing the URL does not bring it back. It stays broken until you open another note.
  Prose.md breaks the moment it opens. This hits a large share of real notes.
- VS Code: n/a (no live preview). The Markdown preview renders links normally.
- Repro:
  - `ctl click e16` (Prose note) → `ctl logs` shows the crash. The screenshot shows raw markers everywhere.
  - In Code.md: `ctl click "has=Some prose before"`, `ctl press End`, `ctl type " See https://example.org now."`.
    `ctl logs` shows the same crash and the python fence turns into raw ```` ``` ```` lines.
    `ctl press Mod+z` → the text is gone and the preview is still raw.
- Screenshot: shots/editor-prose-open.png, shots/editor-url-crash.png, shots/editor-url-after-undo.png
- Source: `src/renderer/src/editor/live-preview.ts:108`. `URL_RE = /https?:\/\/[^\s<>()[\]]+/g` has no capture
  group, but `scan(URL_RE, …)` at `:1009` uses the default `group = 1`. So `m[1]` is `undefined`, and `value.length`
  at `:987` throws.

### 2. Code-block output is lost at random; a failing block often shows "Exit 1" and nothing else
- Severity: high
- Stone: running the same block several times gives different output. A python block that ends in a NameError showed
  `hello world` plus only the first line `Traceback (most recent call last):` on one run. On later runs it showed just
  `hello world`, or nothing at all, under a red `Exit 1 · 0 ms`. The error message itself never appeared. A JS block
  with `console.log(add(2, 3))` showed `5` on one run and no output on the next (`Done · 0 ms`, no Copy button). You
  cannot see why a block failed.
- VS Code: the terminal and notebook output always show the full stderr and traceback.
- Repro: in Code.md, leave a stray `pa` line at the end of the python block (or any undefined name). Then
  `ctl click e61` (the python Run button), wait 5s, and run
  `ctl eval "[...document.querySelectorAll('.cm-run')].map(r=>r.innerText).join(' ### ')"`. Repeat 3–4 times. Do the
  same with the JS block's Run button (`e49`).
- Screenshot: shots/editor-fence-active.png (Exit 1, output is only "hello world"), shots/editor-run-python.png
  (truncated traceback)
- Source (likely): `src/renderer/src/editor/run-code.ts:277-278`. `finally { keyOfRun.delete(id) }` runs as soon as
  `window.stone.code.run` resolves. Chunks that arrive after that are dropped by the `onChunk` listener at `:218-220`
  (`if (!key) return`). The session finishes on the stdout marker, so stderr (and sometimes stdout) that is still in
  flight is thrown away.

### 3. No multi-cursor editing at all
- Severity: high
- Stone: the editor allows only one selection. Mod+D selects the word under the caret, and pressing it again adds
  nothing. Mod+Shift+L, Alt+click, Mod+click and Mod+Alt+ArrowDown all leave a single caret (Alt+click just moves it).
  Column (box) select is not installed either. `sel` reports `"multi": false` throughout.
- VS Code: Mod+D adds the next match, Mod+Shift+L selects every match, Alt+click adds a cursor, Mod+Alt+Down adds a
  cursor below, and Shift+Alt+drag makes a column selection.
- Repro: in Multi.md (`foo bar foo baz foo` on line 1): `ctl click "has=foo bar foo"`, `ctl press Home`,
  `ctl press Mod+d` ×3, `sel` → `[[0,3]]`. `ctl press Mod+Shift+l`, `sel` → unchanged. Then
  `ctl click "has=alpha beta" --mods Alt` and `ctl click "has=delta eps" --mods Alt`, `sel` → one caret.
  `ctl click "has=zeta eta" --mods Mod` and `ctl press Alt+Mod+ArrowDown`, `sel` → one caret.
- Screenshot: shots/editor-modd.png (only the first `foo` is selected, and the other matches are not highlighted)
- Source: `src/renderer/src/editor/Editor.tsx:635-797`. There is no `EditorState.allowMultipleSelections.of(true)`,
  no `rectangularSelection()`/`crosshairCursor()`, and no `highlightSelectionMatches()`.

### 4. Escape sets a hidden trap: the next Tab, however much later, jumps out of the editor and typing is lost
- Severity: high
- Stone: pressing Escape in the editor when there is nothing to close (no selection, menu or panel) quietly arms a
  flag. The next Tab, even after many more keystrokes, does not indent. It moves focus to an invisible
  "Inspector width" column resizer, and whatever you type next goes nowhere. I hit this by accident twice while
  testing: the typed text silently vanished.
- VS Code: Tab always indents. Focus-trap release is a separate, explicit toggle (Ctrl+M) with a status-bar indicator.
- Repro: in Multi.md: `ctl click "has=delta eps"`, `ctl press End`, `ctl press Escape`,
  `ctl type " typed after escape"`, `ctl press ArrowLeft --repeat 3`, `ctl press Tab`.
  `ctl eval "document.activeElement.className"` → `colresizer`. Then `ctl type "x"` and `ctl doc` → no `x` anywhere.
- Source: `src/renderer/src/editor/Editor.tsx:756-774`. `tabEscapes = true` on any unhandled Escape, cleared only by
  the next Tab. It should expire on the next keystroke or caret move.

### 5. Clicking into formatted text: the line reflows under the mouse, so double-clicks select the wrong thing
- Severity: medium
- Stone: on a line without the caret, markers are hidden. The first click reveals them (`**`, `*`, backticks, `==`),
  which pushes the rest of the line sideways. The second click of a double-click then lands on different text.
  Double-clicking the word "italic" selected `**,` instead. A single click on "here" (in `**bold words here**`) put the
  caret in the right place, but the word jumped 17px to the right.
- VS Code: text never moves under the mouse, so double-click always selects the word clicked.
- Repro: in Live.md: `ctl click "has=Last plain"` (caret off the line). Find the word's position with
  `ctl eval` and a Range over the text node "italic" (it was at 711,456). Then `ctl click 711,456 --double` and read
  the selection → `"**,"`.
- Screenshot: shots/editor-live-idle.png (idle) vs shots/editor-live-click-bold.png (after one click, the line has
  widened)
- Source: `src/renderer/src/editor/live-preview.ts:846-853` (`liveLines`, which reveals the markers on any line with
  a caret)

### 6. Moving the caret onto a code fence's opening line makes the whole block jump
- Severity: medium
- Stone: while the caret is on a code block's body, the opening fence is drawn as a "PYTHON / Copy" header. Arrowing
  onto the ```` ```python ```` line swaps the header for the raw line, and every line of the block moves up by about
  29px. Arrowing away moves it back. The caret also loses its column: ArrowUp from `def gr|eet` lands at column 0 of
  the fence. Headings behave the same way on a smaller scale, shifting sideways as their `#` appears.
- VS Code: no layout change as the caret moves.
- Repro: in Code.md: `ctl click "has=Some prose before"`, `ctl press ArrowDown --repeat 3` (inside the python body),
  then `ctl press ArrowUp --repeat 2`. Compare the screenshots.
- Screenshot: shots/editor-fence-active.png vs shots/editor-fence-open-line.png

### 7. Accepting a wikilink completion leaves the caret inside `]]`
- Severity: medium
- Stone: `[[` auto-closes to `[[]]` and opens the note menu. Enter inserts the title, but the caret stays before the
  `]]`. The next thing you type goes inside the link (`[[Multi ok]]]]`), and Enter splits the link across two lines
  (`[[Long note` / `]]`).
- VS Code / Obsidian: completing a link puts the caret after the closing brackets.
- Repro: in Multi.md, on an empty line: `ctl type "See [[Lo"`, `ctl press Enter` → caret at 28 in
  `See [[Long note]]` (before `]]`). Then `ctl press Enter`, `ctl type "And [[Mul"`, `ctl press Enter`,
  `ctl type " ok"` → `And [[Multi ok]]]]`.
- Screenshot: shots/editor-wikilink-complete.png, shots/editor-wikilink-after.png
- Source: `src/renderer/src/editor/Editor.tsx:435-450`. The completion has no `apply` that skips past `]]`.

### 8. Tab does not accept a completion; it indents the line and closes the menu
- Severity: medium
- Stone: with the completion menu open (a wikilink in prose, or `pass` in python), Tab indents the whole line by two
  spaces and dismisses the menu. Only Enter accepts.
- VS Code: Tab and Enter both accept the suggestion.
- Repro: `ctl type "See [[Lo"` then `ctl press Tab` → `  See [[Lo]]`. In the python block, on a new line:
  `ctl type "pa"` then `ctl press Tab` → `  pa`.
- Source: `src/renderer/src/editor/Editor.tsx:740` (`completionKeymap` binds Enter only) and `:766-774` (Tab is
  always an indent)

### 9. Python auto-indent uses 2 spaces inside a 4-space block
- Severity: medium
- Stone: Enter after `def greet(name):` indents by 2 spaces, though the block already uses 4. Mixing the two causes
  IndentationErrors in Python. Tab also indents by 2. There is no indent-size setting and no detection from the
  block's content.
- VS Code: detects indentation from the file (4 here) and shows/changes it in the status bar.
- Repro: in Code.md: `ctl click 'has=def greet'` (scroll up first), `ctl press End`, `ctl press Enter`,
  `ctl type "x = 1"`, `ctl press Enter`, `ctl type "if x:"`, `ctl press Enter`, `ctl type "pass"` →
  `def greet(name):\n  x = 1\n  if x:\n    pass\n    print(...)`
- Source: `src/renderer/src/editor/Editor.tsx:635-680`. No `indentUnit` is configured, so the 2-space default
  applies to every fenced language.

### 10. Mod+Enter inside a code block turns the code line into a task
- Severity: medium
- Stone: Mod+Enter on a python line `pa` rewrote it as `- [ ] pa` inside the fence, which is now broken code.
- VS Code: Mod+Enter inserts a new line below the current one, without splitting it.
- Repro: in Code.md: `ctl click "has=Some prose before"`, `ctl press ArrowDown --repeat 7` (on the `pa` line),
  `ctl press Mod+Enter` → line 10 is `- [ ] pa`.
- Source: `src/renderer/src/editor/Editor.tsx:269-281` and `:728`. `toggleTaskAtCursor` never checks `inProse`.

### 11. Mod+Shift+E both inserts `$$` and splits the editor
- Severity: medium
- Stone: in the editor, Mod+Shift+E inserts a math block (`$$`) and the app's "Split the editor" command also fires.
  You get stray `$$` in the note and a new pane.
- VS Code: one key, one action.
- Repro: `ctl click "has=trailing spaces"`, `ctl press End`, then
  `ctl eval "document.querySelectorAll('.cm-editor').length"` → 2. Run `ctl press Mod+Shift+e` and count again → 3.
  `ctl doc` shows `trailing spaces here   $$`.
- Source: `src/renderer/src/editor/Editor.tsx:727` vs `src/renderer/src/commands.ts:444-448` (split,
  `defaultKeys: ['Mod+Shift+E']`). The editor binding does not stop the global shortcut.

### 12. VS Code line keys do different things: no delete line, and Mod+L does nothing
- Severity: medium
- Stone: Mod+Shift+K inserts `[]()` (make link), so there is no delete-line shortcut. Mod+L does nothing; selecting a
  line is Ctrl+L. Mod+Enter toggles a task (see 10). Join lines has no key. What does match VS Code: Alt+Up/Down,
  Shift+Alt+Down, Mod+] / Mod+[ and Mod+/.
- VS Code: Mod+Shift+K deletes the line, Mod+L selects the line (repeat to extend), Ctrl+J joins lines.
- Repro: in Multi.md: `ctl click "has=alpha beta"`, `ctl press Mod+Shift+k` → `alpha beta gamma[]()`.
  `ctl press Mod+l` and `sel` → unchanged. `ctl press Ctrl+l` and `sel` → the whole line.
- Source: `src/renderer/src/editor/Editor.tsx:723` shadows CodeMirror's `Shift-Mod-k` deleteLine.

### 13. The find panel is the stock CodeMirror one: no match count, no find in selection, not seeded from the word
- Severity: medium
- Stone: Mod+F opens a plain panel at the bottom of the editor with lowercase buttons ("next", "previous", "all",
  "match case", "regexp", "by word", "replace", "replace all"). It has no "3 of 5" count and no find-in-selection
  toggle. The query is not filled from the word at the caret. Mod+Alt+F (VS Code's replace) and Mod+H do nothing.
  Find and replace are always shown together. The first click on "replace" only selected the next match instead of
  replacing it. What works: Enter cycles and wraps, every match is highlighted, regex replace with `$1` works,
  replace-all undoes in one step, and the panel is sticky at the bottom in long notes.
- VS Code: a compact widget at top right with an "n of m" count, a find-in-selection toggle, the word at the caret
  pre-filled, Mod+Alt+F for replace, and F3/Mod+G to step.
- Repro: in Multi.md: `ctl click "has=foo bar foo"`, `ctl press Mod+f` → `Find` is empty. `ctl type foo`,
  `ctl press Enter` ×4 → cycles 0-3, 8-11, 16-19, 0-3. For regex: `ctl click e52`, `ctl click e46`,
  `ctl press Mod+a`, `ctl type '(\w+) (beta)'`, `ctl type '$2-$1' --into e56`, `ctl click e57` (no change),
  `ctl click e58` → `beta-alpha gamma`.
- Screenshot: shots/editor-find-panel.png, shots/editor-find-matches.png, shots/editor-find-long.png

### 14. A failed save leaves the status reading "Saving" for good, names a temp file, and does not retry
- Severity: medium
- Stone: when the write fails, the toast says Stone "is not allowed to open “.stone-35578-1796077324860.tmp”". That
  is an internal temp name, not the note. The header keeps showing a yellow "Saving" and the tab keeps its dirty dot.
  Once the folder is writable again nothing retries; the note stays unsaved until you press Mod+S (which does work) or
  type again.
- VS Code: shows an error that names the file, with Retry/Overwrite actions, and the tab stays clearly dirty.
- Repro: open Multi.md and click in it. `chmod 555 $SESSION/vault`, `ctl type " X2"`, wait 2.5s. `ctl state toasts`
  shows the temp-file message, and `ctl snapshot | grep Sav` → `"Saving"`. Then `chmod 755 $SESSION/vault`, wait,
  and `ctl doc` → still `dirty: true`. `ctl press Mod+s` → saved.
- Screenshot: shots/editor-save-error.png
- Source: `src/renderer/src/store.ts:1235-1251` (`saveDoc` toasts and leaves `dirty`, with no retry or error state)

### 15. No line numbers, and go to line is hidden
- Severity: medium
- Stone: there are no line numbers, not even in code blocks, and no setting to turn them on (`Settings` has only
  vim mode and spellcheck among editor options). Python tracebacks cite `<block 1>, line N`, which you then have to
  count by hand. Go to line exists at Mod+Alt+G (CodeMirror's default), but it is not in the command palette, and
  Ctrl+G does nothing.
- VS Code: line numbers are on by default, and Ctrl+G / the palette has "Go to Line".
- Repro: `ctl commands | grep -i line` → nothing. `ctl press Ctrl+g` → nothing. `ctl press Mod+Alt+g` → a
  "Go to line:" field. `ctl press Mod+a`, `ctl type 5`, `ctl press Enter` → caret on line 5.
- Screenshot: shots/editor-gotoline.png

### 16. Code wraps with no hanging indent, and wrapping cannot be turned off
- Severity: medium
- Stone: `lineWrapping` is on for the whole note, code included. A long JS line wraps back to column 0, so the
  continuation of an indented `if` looks like top-level code.
- VS Code: wrapping is off by default; when on, it indents the continuation lines. Alt+Z toggles it.
- Repro: open Wrap.md (one long `const config = …` line and an indented long `return …` line).
- Screenshot: shots/editor-code-wrap.png
- Source: `src/renderer/src/editor/Editor.tsx:672`

### 17. Undo is time-based: one Mod+Z removes a whole sentence
- Severity: low
- Stone: everything typed without a 500ms pause is one undo step. Typing "one two three … ten" and pressing Mod+Z
  removes all ten words. A quick Enter followed by typing is merged too.
- VS Code: undo stops at word boundaries while typing.
- Repro: in Multi.md, at the end of a line: `ctl type " one two three four five six seven eight nine ten"`,
  `ctl press Mod+z` → all of it is gone.
- Source: `src/renderer/src/editor/Editor.tsx:640` (`history()` with the default `newGroupDelay`)

### 18. Typing `*`, `_` or a backtick over a selection replaces it instead of wrapping it
- Severity: low
- Stone: `(`, `[` and `"` wrap a selection, but `*` and a backtick replace the selected word, which is easy to do by
  accident in a markdown editor.
- VS Code: the Markdown language config wraps the selection with `*`, `_` and backticks.
- Repro: `ctl click "has=zeta eta" --double` (selects "theta"), `ctl type '*'` → `zeta eta *`. Use `` '`' `` for the
  backtick.

### 19. Pressing Enter twice on an empty nested list item leaves a stray line holding one space
- Severity: low
- Stone: on a new empty nested item, the second Enter leaves a line holding a single space, and the next item
  continues at the same depth. The list does not outdent or end.
- VS Code (with the common markdown extensions) / Obsidian: Enter on an empty item outdents it, then ends the list.
- Repro: in Lists.md: click "banana", `ctl press End`, `ctl press Enter`, `ctl type "blueberry"`, `ctl press Tab`,
  `ctl press Enter`, `ctl press Enter`, `ctl type "after"` → `  - blueberry\n \n  - after`.
- Screenshot: shots/editor-list-enter.png

### 20. Large notes: keystroke cost grows with note length, and markup can stay raw after a long jump
- Severity: low
- Stone: one keystroke's update takes about 2ms at 403 lines and about 14ms at 5003 lines (synthetic `view.dispatch`
  timing), because decorations rescan the whole document each time (`doc.toString()`, `scanFences`). Scrolling a
  400-line note is smooth (worst frame 9ms). In a freshly opened 5003-line note, the first find jump to line ~4995
  showed `**dolor**` and backticks raw. They were still raw after 4s and only rendered once the caret moved. I
  couldn't reproduce this once the note had been fully parsed.
- VS Code: per-keystroke work does not depend on file length.
- Repro: open Huge.md, click a line, then
  `ctl eval "(()=>{…dispatch 20 single-char inserts and time them…})()"`. For the raw markup: `ctl press Mod+f`,
  `ctl type "item 4995"`, `ctl press Enter`.
- Screenshot: shots/editor-find-long.png, shots/editor-huge-after-wait.png
- Source: `src/renderer/src/editor/live-preview.ts:843-856`. The marks plugin at `:1715-1722` does not rebuild when
  the syntax tree finishes parsing.

### 21. One click on a rendered wikilink opens it, so there's no way to click into a link to edit it
- Severity: low
- Stone: a single click on `the list note` opens Lists.md. To edit the link text you have to click beside it and use
  the arrow keys.
- VS Code: links follow on Mod+click; a plain click puts the caret there.
- Repro: in Live.md, click "the list note" (`ctl click 725,486`), then `ctl state activeRelPath` → `Lists.md`.

### 22. Tab in prose indents the whole line instead of inserting at the caret
- Severity: low
- Stone: Tab in the middle of a prose line adds 2 spaces at the start of the line. In markdown, 4 such spaces make a
  code block.
- VS Code: Tab inserts at the caret (and indents only when there is a selection).
- Repro: on the line `See [[Lo]]` with the caret after `Lo`: `ctl press Tab` → `  See [[Lo]]`.

### 23. Unresolved wikilinks look the same as resolved ones
- Severity: low
- Stone: `[[Nonexistent]]` gets the same `tok-link tok-wikilink` styling as `[[Long]]`.
- VS Code: n/a. Obsidian dims unresolved links.
- Repro: open Links.md, then
  `ctl eval "[...document.querySelectorAll('.cm-content [class*=wikilink]')].map(e=>e.className+':'+e.textContent).join(' | ')"`.

### 24. When a note changes on disk while you have unsaved edits, local edits win with no prompt
- Severity: low
- Stone: the local version overwrites the file. The other version is saved as `Multi (conflict 2026-11-30T22-22-28).md`
  and a toast says "Another device had also changed this note", even though the change came from another program on
  the same machine. Nothing is lost, but you are not asked. A clean external change reloads silently, which is good.
- VS Code: offers Compare / Overwrite / Revert.
- Repro: in Multi.md: `ctl press Mod+End`, `ctl type " local"`, and immediately
  `printf 'one\nEXTERNAL 2\nthree\n' > $SESSION/vault/Multi.md`. Then `ctl state toasts`.

### 25. A heading's hidden `#` leaves a gap, so headings sit out of line with body text
- Severity: low
- Stone: when the caret is elsewhere, H1/H2 text starts about 6px right of the paragraph text. "Code", "Lists" and
  "Second heading" all show this.
- Screenshot: shots/editor-fence-active.png ("Code" vs "Some prose before."), shots/editor-live-idle.png

### 26. The run bar repeats the language label, and output can land below the fold
- Severity: low
- Stone: the block header says "PYTHON" and the run bar under it says "PYTHON" again. After Mod+Shift+Enter the
  output appears below the visible area without scrolling into view.
- Screenshot: shots/editor-code-open.png, shots/editor-run-python.png

---

## Already as good as VS Code

- Move line up/down (Alt+Up/Down) in prose. In lists it moves the whole subtree, which is better than VS Code.
- Duplicate line (Shift+Alt+Down), indent/outdent (Mod+] / Mod+[).
- Mod+/ toggles comments correctly in python (`#`) and js (`//`), and uses `<!-- -->` in prose.
- Auto-closing `()[]{}""''`, apostrophe-safe in words (`don't`). Wraps a selection with `(`, `[` and `"`.
- Python keyword and builtin completion inside fences; Enter accepts.
- Regex find/replace with capture groups. Replace-all is one undo step. Every match is highlighted. The panel stays
  pinned at the bottom of long notes.
- Lists: Enter continues bullets and tasks, Tab/Shift+Tab nest and un-nest.
- Mod+Shift+Enter runs the block at the caret; there are run counters, Clear and Restart.
- Autosave (900ms after the last keystroke), a dirty dot on the tab, a Saved/Saving label, Mod+S, and a flush on quit.
- Redo is Mod+Shift+Z. Go to line works (once you know Mod+Alt+G). Ctrl+L selects the line.
- Smooth scrolling and fast typing in a 400-line note.

## stone-ctl problems

- `type` does not turn a typed backslash-n into Enter, though the help says "\n presses Enter". It types the two
  characters `\` and `n` into the editor (and into the go-to-line field). Only a real newline character in the
  argument presses Enter, and shell `$(printf …)` drops a trailing one.
- `click TARGET` scrolls only when the element is outside the window. An element hidden under the sticky note header
  gets clicked "successfully", but the click lands on the header, the editor loses focus, and later typing goes
  nowhere. Seen with `ctl click 'has=def greet'` after scrolling. Checking `elementFromPoint` before clicking would
  catch this.
- No triple-click (`--triple`/`--count`), and `drag` takes no `--mods`, so triple-click line selection and
  Alt/Shift+Alt-drag column selection can't be driven.
- `eval` runs in the page's global scope, so a top-level `const v` in one call breaks the next call with
  "Identifier 'v' has already been declared". You need an IIFE every time.
- Not a tool bug, but worth telling the other auditors: a wrapper script I first wrote at the shared `audit/sc` was
  overwritten by another auditor's wrapper. A few of my earliest commands therefore went to other sessions: one
  `click text=Code` hit nav-session's app, and one `status`/`state` read files-session's app. After that I used
  `editor-session/ed` only.
