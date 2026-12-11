# Stone usability audit: running code and language servers (vs VS Code)

Runnable blocks (one-shot runs and notebook sessions), their output, input, pictures and tables, stopping, running
again, running all; the Problems panel; language-server features in blocks. Checked against decisions 90, 95, 96,
97, 100 and 139. Audited 2026-12-11 on 896bc00 plus the find-bar work, headless through `stone-ctl`.

On this Mac: python3 3.14, node 26, bash, zsh (the login shell), ruby, perl, rustc, swift, javac/jshell 25, cc/c++.
Not installed: go, php, lua, R. Language servers: clangd works; `rust-analyzer` is a rustup proxy that exits 1;
pyright, typescript-language-server, gopls and jdtls are missing.

```sh
cd /Users/rubenhayrapetyan/Downloads/Code/stone
A=<audit>; export STONE_CTL_DIR=$A/session
C(){ node scripts/stone-ctl.mjs "$@"; }
bar(){ node docs/audit/2026-12-11/fixtures/bar.mjs "$@"; }   # the run bar under the block holding that text
xy(){ node docs/audit/2026-12-11/fixtures/coords.mjs "$@"; } # the window point of the Nth character of that text
sh docs/audit/2026-12-11/fixtures/run-notes.sh $A/vault
C launch --fresh --no-build --vault $A/vault --settings '{"codeRunConfirmed": true}'
```
Open a note by clicking it in the tree (`C click 'css=[role=treeitem] >> text=Python'`) before `C select N`; the
numbers are caret offsets in the fixture notes as written.

Fixture notes: **Python.md** (notebook, the default: hello `x = 41`, `print(x + 1)`, a NameError, 3000 lines, a 15 s
loop, two `input()`, `sys.exit(3)`); **Snippets.md** (`notebook: false`: `input()`, `sys.stdin.read()`, stderr plus
`sys.exit(3)`, `read -p` in bash, a Node `readline` question, an SVG); **Shell.md** (bash `exit 2`, `read`, `cd /tmp`,
`pwd`, `sh`, `zsh`, colours and `\r`, `exit 0`); **Node.md** (`const y`, `throw`, `setTimeout`, top-level `await`,
TypeScript, `while (true) {}`); **Compiled.md** (C, C++, a C syntax error, Rust, Swift, Java class and snippet, Ruby,
Perl, Go); **Runaway.md** (an endless print loop, 2 MB from `yes`); **Problems.md** (broken frontmatter, missing
heading and note links, a bad task date, a C block); **Lsp.md** (two separate C programs, C++, Rust).

Counts: 2 high, 14 medium, 9 low.

---

### 1. Zsh blocks in a notebook note never run: the session dies on start
- Severity: high
- Stone: every `zsh` block in a notebook note shows "The Zsh session ended before it could be used." The same block
  runs in a `notebook: false` note.
- Expected: decision 90's sessions list zsh beside bash.
- Repro: `C click 'css=[role=treeitem] >> text=Shell'; C select 192; C press Mod+Shift+Enter; sleep 2; bar 'print -P'`.
  Outside Stone, the driver as written to disk fails with `read-only variable: status`.
- Source: `src/shared/code-kernels.ts:245`: the shell driver assigns `status=$?`, read-only in zsh; the driver is
  shared by the bash and zsh kernels (`:308-318`).

### 2. Node notebook: anything printed after a block returns is thrown away
- Severity: high
- Stone: `setTimeout(() => console.log("late"), 500); console.log("early")` shows `early` and Done; `late` never
  appears, there or under a later block. Run on its own, both print.
- Expected: late output is shown, attached to the running block or the one that caused it; never dropped silently.
- Repro: `C click 'css=[role=treeitem] >> text=Node'; C select 157; C press Mod+Shift+Enter; sleep 2; bar 'setTimeout(() =>'`.
- Source: `src/main/code-session.ts:388-391`: output while no block is current goes to the handshake scanners, which
  drop it; the Node driver ends a block when `run()` settles (`code-kernels.ts:204-215`).

### 3. Outputs are filed by block position: insert a block above and every output moves
- Severity: medium
- Stone: after adding a block above blocks that have run, a new `print("new")` shows `hello from python`, the hello
  block shows `42`, and `print(x + 1)` shows the NameError. Deleting a block shifts them the other way.
- Expected: output belongs to its block; a new block has none.
- Repro: Python.md: `C select 34; C press Mod+Shift+Enter; C select 103; C press Mod+Shift+Enter; C select 10;
  C type 'Inserted:\n\n```python\nprint("new")\n```\n\n'; C press Escape; bar 'print("new")'`.
- Source: `src/renderer/src/editor/run-code.ts:601-603` (`fenceKey` is `${notePath}#${fence.index}`).

### 4. "Run every code block" on first use runs only the first block
- Severity: medium
- Stone: before the one-time consent, Run all shows the consent on the first block; after "Run it" only that block runs.
- Expected: the code's comment: "it is asked once and the rest wait for the answer".
- Repro: `C call updateSettings '{"codeRunConfirmed": false}'; C click 'css=[role=treeitem] >> text=Compiled';
  C run run-code-all; C click "text=Run it"; sleep 6; bar 'std::cout'` → `Run` (never ran).
- Source: `run-code.ts:653-657` starts only the first block; `confirmRun` (`:326-331`) launches only its request.

### 5. "Run every code block" keeps going past a block that fails or is stopped
- Severity: medium
- Stone: in Python.md Run all runs the NameError block (Exit 1) and every block after it; stopping the block waiting
  for input lets the queued blocks run.
- Expected: VS Code and Jupyter stop Run All at the first failing cell; an interrupt cancels the queue.
- Repro: `C click 'css=[role=treeitem] >> text=Python'; C run run-code-all; sleep 20; bar 'for i in range(3000)'` → Done.
- Source: `run-code.ts:659-661` fires every block at once; `pump` in `src/main/code-session.ts` runs each regardless.

### 6. A block waiting for input is killed by the time limit
- Severity: medium
- Stone: leave the first `input()` unanswered 30 s: "Stopped at the time limit · 30.0 s" and a KeyboardInterrupt.
- Expected: decision 96, each line sent restarts the limit "since a person is answering"; waiting should not count.
- Repro: Python.md: `C select 422; C press Mod+Shift+Enter; sleep 33; bar 'name = input'`.
- Source: `src/main/code-session.ts:561` keeps the timer running while `cell.waiting`; the one-shot path the same
  (`src/main/run-code.ts:250`, from the code).

### 7. The first input prompt leaves the caret in the note, so the answer is typed into the code
- Severity: medium
- Stone: typing `Ann` and Enter at the first prompt turned `name = input(...)` into `Annnamename = input(...)`.
- Expected: decision 96 promises only that the field keeps focus between questions; VS Code's input box takes the keys.
- Repro: Python.md: `C select 422; C press Mod+Shift+Enter; sleep 1.5; C eval "document.activeElement.className"`.
- Source: `src/renderer/src/editor/run-input.ts:58` focuses the field only when focus was already in it.

### 8. Bash blocks in a notebook note cannot read input
- Severity: medium
- Stone: `read -p "Name? " n; echo "hello $n"` finishes at once with `hello `. In a `notebook: false` note the input
  line works but `read -p`'s prompt never shows.
- Expected: decision 96 names only Node and Java sessions as not covered.
- Repro: `C click 'css=[role=treeitem] >> text=Shell'; C select 73; C press Mod+Shift+Enter; sleep 2; bar 'read -p "Name'`.
- Source: `src/shared/code-kernels.ts:244` (`eval "$buf" < /dev/null`).

### 9. A block that ends its session shows "Exit null"
- Severity: medium
- Stone: `exit 2` in a bash notebook block, or `os._exit(5)` in Python, shows `Exit null · 1 ms`; run on its own, `Exit 2`.
- Repro: Shell.md: `C select 17; C press Mod+Shift+Enter; sleep 2; bar 'echo "out line"'`.
- Source: `src/main/code-session.ts:433` settles with `code: null`; `statusOf` (`run-code.ts:721`) prints it.

### 10. Node notebook: running a block again fails when it declares a `const` or `let`
- Severity: medium
- Stone: `SyntaxError: Identifier 'y' has already been declared`, the caret on line 1.
- Expected: a re-run works, as Python's does; Chrome's console allows redeclaring across inputs.
- Repro: `C click 'css=[role=treeitem] >> text=Node'; C select 22; C press Mod+Shift+Enter; sleep 2; C press Mod+Shift+Enter`.
- Source: `src/shared/code-kernels.ts:199` (`vm.runInContext` into one context).

### 11. The same JavaScript block means different things in a notebook and on its own
- Severity: medium
- Stone: top-level `await` fails in a notebook (though one-shot blocks are `.mjs` so that it works); `require` works
  in a notebook but fails on its own.
- Repro: Node.md `C select 240; C press Mod+Shift+Enter; bar 'await new Promise'`; Snippets.md `C select 345; ...; bar 'const rl = require'`.
- Source: `src/shared/code-kernels.ts:190,199`; `src/shared/code-langs.ts:615-620`.

### 12. Completion offers the word being typed, from its own half-typed line, and Enter doubles it
- Severity: medium
- Stone: with the caret before `name = input(...)`, typing `Ann` offers only `Annname`; Enter leaves `Annnamename`.
- Expected: VS Code never suggests the word under the caret, and replaces the whole word.
- Repro: Python.md: `C select 422; C type "Ann"; sleep 1; C eval "[...document.querySelectorAll('.cm-tooltip-autocomplete li')].map(l=>l.textContent)"`.
- Source: `src/renderer/src/editor/intellisense.ts:399` includes the line being typed; `:476-477` (`to: match.to`).

### 13. Language-server hovers show raw Markdown
- Severity: medium
- Stone: hovering `add` in a C block shows `### function \`add\``, `---` and a ```` ```cpp ```` fence as text.
- Repro: `C call updateSettings '{"languageServers": true}'; C click 'css=[role=treeitem] >> text=Lsp'; C select 12;
  C type " "; C press Backspace; sleep 5; C hover $(xy 'add(1, 2)' 1); sleep 2; C eval "document.querySelector('.cm-tooltip-hover').textContent"`.
- Source: `src/renderer/src/editor/lsp.ts:58` (`dom.textContent = text`); `src/main/lsp.ts` asks for markdown.

### 14. Language-server problems are underlined but left out of the Problems panel, its counts and F8
- Severity: medium (decision 95 may have meant note checks only)
- Repro: after 13, `C run show-problems; C snapshot` lists only Problems.md's items; `C select 12; C press F8` doesn't move.
- Source: `src/renderer/src/editor/note-problems.ts:150` walks only the note checks.

### 15. Two separate C programs in one note get a false "redefinition of 'main'"
- Severity: medium (may be intended by decision 90, which shows the server every block of a language)
- Source: `src/shared/lsp-docs.ts:49-57` (`virtualText`).

### 16. A language server that exits on start with a code other than 127 is silent and relaunched on every key
- Severity: medium
- Stone: four characters typed in the Rust block started five `rust-analyzer` processes in eight seconds; no message.
- Expected: decision 90, a missing one is said once; VS Code stops restarting a crashing server.
- Source: `src/main/lsp.ts:264`: only exit 127 marks the command failed.

### 17. `sys.exit(3)` in a Python notebook block reports Done (low) — `code-kernels.ts:161-162` swallows SystemExit.
### 18. Notebook tracebacks show Stone's driver frames, and `<block 4>` beside the chip `[3]` (low) — `code-session.ts:411`.
### 19. "Output stopped after 400 KB" while the program runs on to the time limit, keeping the head not the tail (low) — `src/main/run-code.ts:26-27, 221-226`.
### 20. Renaming a note drops its outputs and leaves its old session running (low) — `run-code.ts:601-603`, `code-session.ts:146`.
### 21. `\r` isn't handled, so progress lines run together (low) — `run-code.ts:876-879`.
### 22. A missing interpreter shows the shell's raw "command not found" (low).
### 23. Opening a note raises a red toast for each of its languages that has no server (low; decision 90 says once).
### 24. The palette shows no keys for go to definition, references, rename and quick fix (low; decision 100 may intend it) — `lsp-commands.ts:21-24`.
### 25. A frontmatter error has no mark until it is clicked; the folded properties chip carries none (low).

Working as promised: live output; Stop (button or ⇧⌘⏎) for one-shot and session blocks, Node's busy loop included;
restart and the consent panel; 3000 lines in a capped pane; C, C++, Rust, Swift, Java, Ruby and Perl run; one-shot
`input()` and `sys.stdin.read()` with Enter, Ctrl+D and End input; a notebook's second `input()` keeps focus; SVG,
iTerm2 images and HTML tables under a block, an unknown type left out with a word; the Problems panel, counts, wavy
marks and F8 for note problems; with clangd, marks, hover, F12, ⌘-click, peek, ⇧F12, F2, ⌘. and ⇧⌥F; a missing
pyright reported once.
