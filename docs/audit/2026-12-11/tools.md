# Stone usability audit: find and replace, notifications, themes, the start page, keys, chords and the menu (vs VS Code)

Audited 2026-12-11 against the working tree (0945dc6), headless through `stone-ctl`.

Fixture vault `<audit>/vault`: `Welcome.md` ("stone" in several forms, `stone-age`, `stone_age`, `STONE`, a task due
today); `Replace.md` (`apple Apple APPLE apple-pie Apple-Pie apple_tree` on line 3, the first `apple` at 16–21, two
lines ending in `apple`, `cost: $5.00 and $10.00`, `a.b.c a+b a*b`, two dates); `Links.md` (a link to
`https://example.com/manual`, bold, `[[Welcome]]`, `$x + manual$`); `projects/Plan.md` ("plan" in several cases, a
`## Risks` heading); `code/script.py`, `code/data.json`; `Themes/Rose.css`. A second, empty vault `<audit>/vault2`.

```
cd /Users/rubenhayrapetyan/Downloads/Code/stone
A=<audit>; export STONE_CTL_DIR=$A/session
C="node scripts/stone-ctl.mjs"
$C launch --fresh --no-build --vault $A/vault
```
`select` and `doc` don't reach the plain-text file pane; there use `eval` on
`document.querySelector(".cm-content").cmTile.view`.

Counts: 2 high, 12 medium, 11 low.

---

### 1. ⌘F over a selection while the bar is open makes Replace delete the matches
- Severity: high
- Stone: bar open with Find `apple`, Replace `kiwi`. Click into the note, select a word, press ⌘F. The Replace field
  still shows `kiwi`, but Replace all deletes every `apple` (line 3 becomes `   -pie -Pie _tree`); "Replace this
  match" also deletes. Autosaved; ⌘Z restores in one step. With find in selection on, the same ⌘F drops the limit
  (count "1 of 2" → "7 of 8" while ≡ still shows on). Milder: with the bar closed, ⌘F over a selection reopens it
  with Replace emptied.
- Expected: VS Code puts the selection into Find and keeps the replacement and the find-in-selection limit.
- Repro:
  ```
  $C press Mod+P; $C type Replace; $C press Enter
  $C select 0; $C press Mod+Alt+F
  $C type apple --into 'css=.cm-find input[aria-label=Find]'
  $C type kiwi --into 'css=.cm-find input[aria-label=Replace]'
  $C click 'css=.cm-content'; $C select 16 21; $C press Mod+F
  $C eval 'document.querySelector(".cm-find input[aria-label=Replace]").value'    # "kiwi"
  $C click 'label=Replace all'; $C doc | head -2                                    # every apple gone
  ```
- Source: `editor/find-bar.ts` openFind/openReplace call CodeMirror's `openSearchPanel`, which rebuilds the query
  from the selection without `replace` or `test` (inferred); `update()` copies back only the search text, so the
  Replace field and ≡ go stale; `replacementFor` reads `query.replace`, now `""`.

### 2. A second picker over the first overflows the stack and leaves a picker the keyboard can't use
- Severity: high
- Stone: ⌘K then ⌘P opens both. 12 × "Uncaught RangeError: Maximum call stack size exceeded at
  HTMLDocument.onFocusIn". Focus ends on BODY; typing goes nowhere. Escape twice leaves quick open on screen. Only a
  click into its field recovers. ⌘P then ⌘K, and "Choose a theme…" then ⌘P, the same.
- Expected: VS Code keeps one picker at a time: ⌘P replaces the palette.
- Repro:
  ```
  $C press Mod+K; $C press Mod+P
  $C state quickOpen paletteOpen
  $C press Escape; $C press Escape; $C state quickOpen
  $C eval 'document.activeElement.tagName'      # BODY
  ```
- Source: `lib/focus-trap.ts:72-80` pulls any outside `focusin` back, so two live traps ping-pong; traps in
  `CommandPalette.tsx:45`, `QuickOpen.tsx:75`, `ThemePicker.tsx:40`, none closes the others.

### 3. Regex replace with lookahead or lookbehind does nothing
- Severity: medium
- Stone: regex on, Find `\d+(?=\.00)` shows "1 of 2"; Replace `X`, All changes nothing, no message.
- Expected: `$X.00 and $X.00`.
- Repro:
  ```
  $C press Mod+P; $C type Replace; $C press Enter; $C select 0
  $C press Mod+Alt+F; $C press Alt+Mod+R
  $C type '\\d+(?=\\.00)' --into 'css=.cm-find input[aria-label=Find]'
  $C type X --into 'css=.cm-find input[aria-label=Replace]'
  $C click 'label=Replace all'; $C doc | head -2
  ```
- Source: `find-bar.ts` `replacementFor` runs the regex again on the matched text alone, so lookarounds lose context.

### 4. `\n` and `\t` in a regex replacement are inserted literally
- Severity: medium
- Stone: regex on, Find ` and `, Replace `\n` → `$5.00\n$10.00`.
- Expected: a line break (a tab for `\t`).
- Repro: regex on; `$C type ' and ' --into 'css=.cm-find input[aria-label=Find]'`;
  `$C type '\\n' --into 'css=.cm-find input[aria-label=Replace]'`; `$C click 'label=Replace all'; $C doc`.
- Source: `replacementFor` uses the raw `query.replace`.

### 5. With regex on, a selection put into Find isn't escaped
- Severity: medium
- Stone: select `$5.00`, ⌘F: Find gets `$5.00`, "No results". Decision 144 escapes only the word at the caret.
- Expected: VS Code escapes to `\$5\.00`.
- Repro: regex on (`$C press Mod+F; $C press Alt+Mod+R; $C press Escape`); `$C select 103 108; $C press Mod+F`.

### 6. The current match is invisible inside rendered math
- Severity: medium
- Stone: in `Links.md` Find `manual` "2 of 2": match 2 is inside `$x + manual$`, which stays rendered. Same for
  `5.00` inside `$5.00 and $`. For the link URL the match is revealed but the brackets stay hidden.
- Expected: the current match is always visible; Stone reveals markup when the caret is on the line.
- Repro: `$C press Mod+P; $C type Links; $C press Enter; $C select 0; $C press Mod+F; $C type manual; $C press Enter`,
  then `$C shot x.png --target 'css=.cm-content'`.

### 7. Find and Replace are not commands, and their keys are half-obeyed
- Severity: medium
- Stone: ⌘K "find" lists only "Find references"; no Find in the Edit menu or Settings › Keyboard. Binding ⌘F to
  "Open the trash" gives no clash note; ⌘F opens the trash from the tree but still the find bar in a note. ⌘B (bold)
  the same.
- Expected: ordinary commands in palette, menu and keybindings list, with conflict warnings.
- Source: `editor/find-bar.ts` binds keys in CodeMirror's keymap; `commands.ts` has no find entry.

### 8. A text file opened from quick open isn't focused
- Severity: medium
- Stone: ⌘P `script.py` Enter leaves `activeElement` on BODY; ⌘F and typing do nothing. Notes do get focus.
- Repro: `$C press Mod+P; $C type script.py; $C press Enter; $C eval 'document.activeElement.tagName'`.
- Source: `components/TextFilePane.tsx` never calls `view.focus()`.

### 9. Go to line says "Open a note first." with a code file open
- Severity: medium
- Repro: `$C press Mod+P; $C type script.py; $C press Enter; $C click 'css=.cm-content'; $C press Ctrl+G`.
- Source: `components/QuickOpen.tsx:47`, `noteInFront` false for `doc:` tabs.

### 10. The status bar and the bell vanish whenever no note is in front
- Severity: medium
- Stone: start page, text files, trash and other views have no status bar, so no bell, problems count or Ln/Col.
- Repro: `$C run close-all-tabs; $C eval '!!document.querySelector(".status-bar")'` → false; same with `script.py`.
- Source: `components/StatusBar.tsx:36`.

### 11. A theme previewed in Settings stays after Escape
- Severity: medium
- Stone: hover Tango in Settings › Appearance, Escape: the window stays Tango, the setting still Basalt.
- Expected: decision 105, Escape puts back the theme from before the preview.
- Repro: `$C press Mod+,`; Tango's ref from `$C snapshot --root 'css=[role=dialog]' | grep '"Tango"'`;
  `$C hover <ref>; $C press Escape; $C eval 'document.documentElement.dataset.theme'` → `tango`.
- Source: `components/SettingsModal.tsx:76-85` closes without `endPreview(null)`.

### 12. The Settings section list has three blank entries
- Severity: medium
- Stone: three empty clickable rows between "Code" and "Text snippets".
- Repro: `$C press Mod+,; $C snapshot --root 'css=[role=dialog]' | sed -n '/"Code"/,/Text snippets/p'`.
- Source: `SettingsNav.tsx:11` reads `.eyebrow`; `FormatterSettings.tsx`, `LanguageServerSettings.tsx`,
  `DebuggerSettings.tsx` start with `<b>`.

### 13. With no window, menu commands are silently dropped (code)
- Severity: medium
- Stone: after the last window closes, New window, Open folder…, Open a recent vault… and Settings… do nothing.
- Source: `src/main/menu.ts:81-83`, `src/main/index.ts:404-406`.

### 14. The theme picker dims the window it previews
- Severity: medium
- Source: `ThemePicker.tsx:63` uses `overlay` with `--bg-scrim`.

### 15. Keep case resets each time the bar closes (low)
### 16. `\n` in Find matches a line break with regex off (low) — the query has no `literal: true`.
### 17. A multi-line selection is put into Find (low) — VS Code seeds only from a single-line selection.
### 18. "Clear all" leaves error toasts on screen (low) — `NotificationsBell.tsx:62`.
### 19. Toasts are drawn over the notifications list (low)
### 20. The notifications list opened from the palette isn't focused (low) — typing edits the note behind it.
### 21. The menu shows a key against a command that no longer runs it (low) — `menu-sync.ts`.
### 22. Window › Window is a dead item, and the window list is missing (low) — `src/main/menu.ts:207`.
### 23. The start page's "Open another vault…" is a dead end with no recent vaults (low)
### 24. The empty-vault start page puts keys ~1,500 px from their actions and offers "Open a folder" twice (low)
### 25. "word wrap" doesn't find "Stop wrapping long lines" in the palette or the keyboard list (low)

Checked and working: find count, toggles and their keys, invalid expression, `^` replace-all, keep case on mixed
and hyphenated words, find in selection when not reopened, replace-all one undo in notes/.py/.json, ⌘G/F3/⌘⇧G,
seeding from the caret word in text files, ⌘Enter and ⌘⌥Enter; notification repeats counted; high contrast, the
theme picker's preselection, filtering and Escape, vault themes; keybinding clash note, unpressable-pair note,
recording and using ⌘K ⌘X, Reset, ⌘K unbound; menu names following zen mode and the status bar; ticking today's task
from the start page.
