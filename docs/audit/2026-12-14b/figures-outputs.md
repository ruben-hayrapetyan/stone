# Stone usability audit: what code blocks produce, program figures and diagrams (vs Jupyter, VS Code notebooks and Obsidian's code-running plugins)

Audited 2026-12-14 against the working tree (86907b3, the existing build, `--no-build`), headless through `stone-ctl`.
Plain and rich output, errors, figures and Mermaid, outputs through edits, splits and exports, fast output, themes.
Starting runs, input and stopping were the second audit's (`docs/audit/2026-12-11/run.md`); only what is still broken
or new is here.

On this Mac: python3 3.14 (no matplotlib, pandas, numpy or PIL), node 26, ruby, cc, java 25. Homebrew's python3.9 has
matplotlib 3.9.4 and pandas 2.2.3, so the rich-output findings switch Python to it through Settings › Code (`codeRunners`),
which is what a user with such a Python would do; nothing was installed.

Fixture vault `<audit>/vault`, made by `<audit>/make-vault.py`: **Python.md** (notebook: hello, an error two frames
deep, a syntax error, both streams, 5000 lines, a `\r` progress line, one 200 kB line, a last value, a NameError);
**Rich.md** (notebook: `display()` of HTML, an SVG and a PNG as last values, matplotlib left open, a DataFrame, a block
that opens a figure then raises, the next block, an 80-row HTML table, HTML with a script, `plt.show()` twice);
**Snippets.md** (`notebook: false`: `display()`, a figure left open, errors in Python, JavaScript, Ruby, bash, C and
TypeScript, 200000 fast lines, 50000 prints, C that crashes after printing, Ruby printing once a second, `plt.show()`);
**Node.md**, **NodeRun.md** (Node notebooks: a value, a throw two frames deep, stderr then stdout; a throw stopping Run
all); **Streams.md** (stderr then stdout in Python and bash); **Figures.md** (chart, tree, graph, memory, hash, bitfield,
grammar, algo, list, mermaid, svg, a broken chart and a broken tree); **Boxes.md** (the `boxes` figure Diagram draws for
Java.md); **Java.md** (a class, then statements to Diagram); **JavaBad.md** (a block that throws, one that will not
compile); **Many.md** (70 one-line Python blocks); **Split.md**, **Edit.md** (two and three blocks); **Export.md** (a block,
a chart, a Mermaid diagram, a tree); **Nested.md** (a block in a list item, a block and a chart in callouts, a broken
Mermaid diagram); **Fast.md** (50000 prints in a notebook); **Links.md** (HTML output with a link).

```
cd /Users/rubenhayrapetyan/Downloads/Code/stone
A=<audit>; export STONE_CTL_DIR=$A/session
C="node scripts/stone-ctl.mjs"
python3 -I $A/make-vault.py $A/vault
$C launch --fresh --no-build --vault $A/vault --settings '{"codeRunConfirmed": true}'
off()  { node $A/off.mjs "$1"; }                               # caret offset of that text in the focused note
runb() { $C select $(off "$1"); $C press Mod+Shift+Enter; }     # run the block holding that text
bar()  { node docs/audit/2026-12-11/fixtures/bar.mjs "$@"; }    # the run bar under the block holding that text
outs() { $C eval "$(cat $A/outs-ed.js)"; }                      # every run bar in every split, after its block's first line
py39() { $C call updateSettings '{"codeRunners": {"python": "/opt/homebrew/bin/python3.9 {file}"}}'; }  # before the note's session starts
```
`off.mjs`, `outs-ed.js` and `outs.js` (the bars of the focused note with the kind and size of each picture or frame)
are in `<audit>/`. Pictures were looked at with `$C shot`; `bar` reads text only, so pictures are checked with `outs.js`.

Counts: 1 high, 12 medium, 10 low.

---

### 1. A block that prints many short lines freezes the whole window for over a minute
- Severity: high
- Stone: `for i in range(50000): print(i)` (290 kB) runs in 48 ms, then the window answers nothing for 71 s: no
  clicks, no keys, no Stop. The same in a notebook block (77 s) and on its own (73 s); 200000 lines took about 100 s.
  A runaway print loop can't be stopped until the 400 kB limit is reached and drawn. 5000 lines are fine.
- Expected: output drawn as it comes without stalling, as Jupyter (which batches stream messages) and VS Code's
  output do; decision 173's limit is meant to keep a chatty program harmless.
- Repro:
  ```
  $C call openNote '"Fast.md"'
  $C eval "document.querySelector('.cm-run__go').click()"
  time $C eval 1          # once the output starts: about 70 s (`press`/`click` here time out at 90 s)
  bar 'range(50000)' 80   # Done · 48 ms
  ```
- Source (code): every chunk from main is its own IPC message (`src/main/run-code.ts:224`, one per `data` event; with
  `PYTHONUNBUFFERED` that is one per line), and each one in `editor/run-code.ts` appends to the whole text (`:277`),
  joins every chunk again for Copy (`:909`) and sets the growing span's whole text (`:961`): quadratic in the output.

### 2. Outputs past the sixtieth block are dropped, from this note or any other
- Severity: medium
- Stone: Run all in Many.md (70 blocks): blocks 0 to 9 show no output and no status; blocks 10 to 19 keep their text but
  lose `[n]`, Done and Clear. Split.md's two outputs, run before, are gone too, as were Rich.md's pictures earlier in the
  session.
- Expected: a notebook keeps every cell's output (Jupyter, VS Code); the comment says the cap is for "notes a user opens
  in one sitting", but it counts blocks.
- Repro:
  ```
  $C call openNote '"Split.md"'; $C run run-code-all; outs          # first output, second output
  $C call openNote '"Many.md"'; $C run run-code-all                  # wait ~15 s
  bar 'print("block 0")'; bar 'print("block 12")'                    # Run | Restart ; Run | Copy | Restart | block 12
  $C call openNote '"Split.md"'; outs                                # Run | Restart, twice
  ```
- Source: `editor/run-code.ts:142,176`, `MAX_KEPT = 60` entries in `runs`, one per block, oldest dropped.

### 3. A second split of the same note shows each output under the wrong block
- Severity: medium
- Stone: run Split.md's two blocks, add a block above them (on disk or by typing), then split. The new split shows
  "first output" and `[3]` under the new block, "second output" under the first block, and nothing under the second;
  the old split is right. Running a block in either split files its output under the other split's neighbour.
- Expected: decision 154, output stays with its block; both views of one note show the same outputs.
- Repro:
  ```
  $C call openNote '"Split.md"'; $C run run-code-all
  python3 -c "p='$A/vault/Split.md';t=open(p).read();open(p,'w').write(t.replace('# Split\n\n','# Split\n\nNew:\n\n\`\`\`python\nprint(\"new\")\n\`\`\`\n\n',1))"
  $C run split; outs     # split 2: print("new") => [3] ... first output; print("first output") => [4] ... second output
  ```
- Source: `editor/fence-ids.ts:53`, a new editor state numbers fence lines from 0 top down, while the first state's ids
  were handed out in the order lines appeared; the run key is `${notePath}@${id}` (`run-code.ts` `fenceKey`).

### 4. A figure opened by a block that fails is drawn under the next block that runs
- Severity: medium
- Stone: in Rich.md, the block that plots "from the failing block" and then raises shows only its traceback. Running
  `print("next block")` afterwards shows "next block" and the failing block's plot under it.
- Expected: Jupyter's inline backend draws a cell's figures when it ends, error or not, under that cell; a later cell
  never inherits them.
- Repro:
  ```
  py39; $C call openNote '"Rich.md"'
  runb 'raise ValueError("after the figure")'; runb 'print("next block")'
  bar 'print("next block")'; $C eval "$(cat $A/outs.js)"    # next block: SPAN "next block", IMG(612x477)
  ```
- Source: `shared/code-kernels.ts:184`, `show_open_figures()` runs only when the block succeeds; the figure stays open in
  pyplot for the next block's call.

### 5. Exported HTML shows every figure, Mermaid diagram and drawing as its source text
- Severity: medium
- Stone: Figures.md exported as HTML has 13 `<figure>`s and no `<svg>`: each chart, tree, graph, hash, algo, Mermaid and
  `svg` block is its source in a `<pre>`. The PDF export draws them all.
- Expected: the manual's Program figures: they "print into an export"; decision 554 did the same for maths (MathML). The
  figures are drawn from the source synchronously (`renderVizStill`), so the page could carry their SVG.
- Repro:
  ```
  $C call openNote '"Figures.md"'; $C dialogs --answer "\"$A/out/Figures.html\""; $C run export-html
  grep -c '<svg' $A/out/Figures.html                   # 0
  grep -o '<figure class="[^"]*"' $A/out/Figures.html | sort | uniq -c
  ```
- Source: `shared/markdown-html.ts:608-614` writes the figure as source; only the print window (`print/index.ts`
  `renderDiagrams`, `renderDrawings`, `renderProgramFigures`) draws it, and `main/export.ts` `noteToHtmlDocument` doesn't.

### 6. Run output is in no export: not the PDF, not the HTML, not print
- Severity: medium (the manual's "Nothing is written back into the note" may have meant this)
- Stone: Export.md with its block run ("exported output" under it): the PDF and the HTML show the code and the figures but
  not the output. A notebook's results, tables and matplotlib pictures included, can't be shared from Stone at all.
- Expected: Jupyter's and VS Code's HTML and PDF exports carry each cell's output under it; a notebook is read with its
  results.
- Repro:
  ```
  $C call openNote '"Export.md"'; runb 'exported output'
  $C dialogs --answer "\"$A/out/Export.pdf\""; $C run export-pdf; pdftotext $A/out/Export.pdf - | grep -c 'exported output'   # 1, the code line
  $C dialogs --answer "\"$A/out/Export.html\""; $C run export-html; grep -c 'exported output' $A/out/Export.html   # 1, the code line
  ```

### 7. `display()` is a NameError in a block run on its own, and a figure left open draws nothing there
- Severity: medium
- Stone: in Snippets.md (`notebook: false`), `display(T())` fails with `NameError: name 'display' is not defined`;
  `plt.plot([1, 2, 3])` ends "Done" with no picture. In a notebook both draw. Only `from stone_display import display`
  works, and the manual's Running code blocks topic never mentions `display`, pictures or tables.
- Expected: decision 97, `display(x)` shows x as Jupyter would; in Jupyter `display` is always defined. The block runs
  with Stone's helpers on its path already.
- Repro:
  ```
  py39; $C call openNote '"Snippets.md"'
  runb 'return "<b>bold</b>"'; bar 'return "<b>bold</b>"'           # NameError: name 'display' is not defined
  runb 'plt.plot([1, 2, 3])'; bar 'plt.plot([1, 2, 3])'             # Run | Done · 314 ms | Clear, no picture
  ```
- Source: `shared/code-kernels.ts` puts `display` in the notebook scope only; `main/python-display.ts` adds the folder
  to PYTHONPATH but nothing imports it for a one-shot run.

### 8. Programs other than Python show nothing until they end, and lose what they printed when they crash
- Severity: medium
- Stone: Ruby printing "tick" once a second shows nothing for 4 s, then all four lines. A C program that prints "got this
  far" and then dereferences null shows only "Killed by SIGSEGV"; the line it printed is lost. Ruby's error also comes
  out before the "start" it printed first.
- Expected: the manual, "Output appears below the block as it is printed"; a terminal and VS Code's terminal show both
  lines as they happen. Python gets this through `PYTHONUNBUFFERED`; other languages buffer a pipe fully.
- Repro:
  ```
  $C call openNote '"Snippets.md"'
  runb 'got this far'; bar 'got this far'                    # Run | Killed by SIGSEGV · 465 ms | Clear
  runb 'tick #{i}'; bar 'tick #{i}'                          # at 2.5 s: Stop | Running… | End input (no ticks)
  runb 'x.length'; bar 'x.length'                            # the NoMethodError, then "start"
  ```
- Source (code): `main/run-code.ts` spawns with pipes; only Python is told not to buffer.

### 9. A code block in a list item runs with the item's indent, so Python fails
- Severity: medium
- Stone: the indented block under "- A step in a list:" has a Run bar, and running it gives `IndentationError:
  unexpected indent` on `print("in a list")`. The HTML export writes the same block without the indent.
- Expected: CommonMark takes the list item's indent off a fenced block's lines; Obsidian's Execute Code runs it.
- Repro:
  ```
  $C call openNote '"Nested.md"'
  $C select $(( $(off 'print("in a list")') + 2 )); $C press Mod+Shift+Enter
  $C eval "document.querySelector('.cm-run').innerText"      # IndentationError: unexpected indent
  ```
- Source: `editor/run-code.ts:627`, `runnableFences` takes each line whole.

### 10. A code block or figure in a callout or quote is shown as plain text: no Run, no figure
- Severity: medium
- Stone: in Nested.md, the Python block in a `[!note]` callout reads as two lines of prose, "python" and the code, with no
  Run bar; the `chart` in a `[!example]` callout is three lines of text. The HTML export draws the first as code and the
  second as a figure (as source, see 5).
- Expected: Obsidian renders code blocks, Mermaid and plugin blocks inside callouts and quotes; decision 544 made tables
  there draw.
- Repro:
  ```
  $C call openNote '"Nested.md"'; $C shot $A/nested.png
  $C eval "document.querySelectorAll('.cm-run').length"     # 1, only the list item's block
  ```
- Source (code): the fence scan (`@shared/fences` `fenceOpening`, `editor/fence-index.ts`) does not read a fence after
  a `> ` prefix.

### 11. Java errors in a notebook point at jshell's snippet numbers, not the block's line
- Severity: medium
- Stone: JavaBad.md's first block fails on its third line; the error says `at (#11:1)`, and names the variable
  `"REPL.$JShell$11.s"`. In a block with a class and a call (J1 below), `at Box.get (#9:5)` and `at (#10:1)`, where the
  call is the block's line 8.
- Expected: an error names the block's line, as the Python and Node notebooks now do (`<block 2>`, line 5) and as a Java
  block run on its own does.
- Repro:
  ```
  $C call openNote '"JavaBad.md"'; runb 's.length()'; bar 's.length()' 600     # … is null | at (#11:1)
  ```
- Source (code): `shared/code-kernels.ts` hands the block to jshell, which numbers each statement as a snippet; nothing
  maps `#n:line` back.

### 12. A `boxes` figure draws a variable's arrow underneath the box between, so it seems to point at the wrong object
- Severity: medium
- Stone: Diagram on Java.md's statements writes the right source (`a -> o1`, `b -> o2`, `c -> o1`), but `b`'s arrow
  runs straight into the first Node at its `v` row and out of its top right corner to the second; read as drawn, `b` is
  the first Node, with three arrows into it. Boxes.md holds the same source.
- Expected: the figure's point, in the manual's words "two variables that turned out to be one object come out as one
  box with two arrows into it", needs each arrow to reach its own box visibly; field pointers already bow clear.
- Repro:
  ```
  $C call openNote '"Boxes.md"'; $C shot $A/boxes.png --target 'css=.cm-embed--viz-boxes'
  $C eval "[...document.querySelectorAll('.cm-embed--viz-boxes path.viz-wire')].map(p=>p.getAttribute('d'))"
  # b: M 49.6 80 C 175.1 80, 175.1 35, 300.6 35, through the first box at x 154.6–246.6, y 22–96
  ```
- Source: `viz/memory.ts:987`, a root's wire is `elbow(from, to)` whatever lies between; only field pointers that go
  backwards bow (`:997`).

### 13. A broken Mermaid diagram leaves Mermaid's error graphic in the page, and the window later slides up under it
- Severity: medium
- Stone: open Nested.md (its Mermaid block will not parse), then open the manual at "Drawing a Java block's objects":
  the whole window moves up 50 px. The top bar (vault, Notes, search, settings) is gone off the top, and Mermaid's bomb
  and "Syntax error in text" show at the bottom. The wheel can't scroll it back; it stays through other notes and the
  manual closing, until a reload. The help link on a broken figure opens the manual the same way.
- Expected: a broken diagram is contained in its own box; nothing outside the app's root.
- Repro:
  ```
  $C call openNote '"Nested.md"'
  $C eval "[...document.body.children].map(e=>e.id||e.className)"         # root, seltoolbar, dstone-mermaid-1
  $C call openDocs '"figures"' "\"Drawing a Java block's objects\""
  $C eval "document.body.scrollTop"; $C shot $A/leak.png                  # 50.5; bomb at the bottom, no top bar
  ```
- Source (code): `editor/widgets.ts` `MermaidWidget`: a failed `mermaid.render` leaves its scratch `d<id>` element on
  `document.body`; nothing removes it.

### 14. Mermaid diagrams keep the theme Stone had when the first one was drawn (low)
- Launched in Basalt (dark) and switched to Limestone (light): Mermaid boxes stay black with pale arrows on the white
  page, in every note, until Stone restarts. Started light and switched dark, they stay light grey. Program figures and
  `svg` blocks follow the theme.
- Repro (`goto` is `<audit>/goto.mjs`, scrolling the note to a text):
  ```
  $C call openNote '"Figures.md"'; node $A/goto.mjs '```mermaid' center       # launched dark
  F="getComputedStyle(document.querySelector('.cm-embed--mermaid svg .node rect, .cm-embed--mermaid svg rect')).fill"
  $C eval "$F"                                    # rgb(31, 32, 32)
  $C call updateSettings '{"theme":"light"}'; $C eval "$F"; $C shot $A/m.png --target 'css=.cm-embed--mermaid'   # still rgb(31, 32, 32)
  ```
- Source: `editor/widgets.ts:805-815`, `initialize` once with the theme of that moment; `eq` compares the source only.

### 15. A broken Mermaid diagram says only "Parse error on line 3:" (low)
- The box shows the first line of Mermaid's message, which ends at its colon; the reason (what was expected), the
  source and a way to the manual are left out. A broken program figure shows all three (the manual: "never dropped …
  with your source still in it").
- Repro: `$C call openNote '"Nested.md"'`, `$C eval "document.querySelector('.cm-embed--mermaid').innerText"`.
- Source: `editor/widgets.ts:849`, `err.message.split('\n')[0]`.

### 16. A line written to the error stream and the next line of output run together (low)
- Node: `console.error("to stderr"); console.log("to stdout")` shows `to stderrto stdout` and a blank line. Bash in a
  notebook: `bash errbash out` (once, the two lines the other way round). Decision 539 passes the held newline on before
  stderr, not before stdout. Python is right.
- Repro: `$C call openNote '"Node.md"'; runb 'to stderr'; bar 'to stderr'`; `$C call openNote '"Streams.md"';
  $C run run-code-all; $C eval "[...document.querySelectorAll('.cm-run__out')].map(o=>o.textContent)"`.
- Source: `shared/session-scanner.ts` `settle`.

### 17. Node notebook errors name `<block 3>` beside the chip `[2]` (low)
- The second audit's run 18, fixed for Python in decision 169; Node's driver still counts its own blocks.
- Repro: `$C call openNote '"NodeRun.md"'; $C run run-code-all; bar 'stop here'` → `[2] | Exit 1 … <block 3>:1`.
- Source: `shared/code-kernels.ts`, the Node `wire` ignores the label it is given.

### 18. Python tracebacks show no code in a notebook, and a deleted scratch file on their own (low)
- A notebook traceback reads `File "<block 2>", line 5, in <module>` with no line of code under it (Jupyter shows the
  line with an arrow); run on its own the code shows, under
  `/var/folders/…/stone-run-gtjsYd/main.py`, a file removed when the run ends. Neither can be clicked to the line.
- Repro: `$C call openNote '"Python.md"'; runb 'f(1)'; bar 'f(1)'`; `$C call openNote '"Snippets.md"'; runb 'f(1)'; bar 'f(1)'`.

### 19. A picture or table in the output can't be copied or saved (low)
- A right-click on a matplotlib picture opens no menu; Copy is offered only when there is text, so a block that only
  draws or only shows a DataFrame has none. VS Code copies or saves an image output; Jupyter's browser does.
- Repro: `py39; $C call openNote '"Rich.md"'; runb 'pd.DataFrame'; bar 'pd.DataFrame'` → `[3] | Done · 268 ms | Clear |
  Restart`, no Copy; `runb 'from the failing block'; $C click 'css=.cm-run__figure' --right; $C popup` → "No native
  menu is open", and `snapshot` shows no menu in the page.

### 20. No command clears every output (low)
- Clear is per block; the palette has nothing like VS Code's and Jupyter's "Clear All Outputs" (`$C commands | grep -i
  clear` lists none). With 2 above, a long notebook is emptied block by block or by a restart.

### 21. Diagram drops its figure when the tab is switched, saying the note "had closed"; its errors read badly (low)
- Press Diagram and open another note in the same pane while the JVM works: back on Java.md the bar says "Drawn, but the
  note had closed. Press Diagram again." The note was open in its tab all along, and a Run would have kept its output.
  A block that will not compile reads "… location: class Java block 1 above it threw java.lang.NullPointerException.",
  two messages run together; a throw names `"REPL.$JShell$8.s"` and no line.
- Repro: `$C call openNote '"Java.md"'`, click the second Diagram (`$C snapshot | grep Diagram`), at once
  `$C call openNote '"Boxes.md"'`, wait 12 s, `$C call openNote '"Java.md"'`, `bar 'System.out.println("made")'`;
  `$C call openNote '"JavaBad.md"'`, Diagram on each block.
- Source: `editor/run-code.ts` `writeDiagram` gives up once `target.view.dom.isConnected` is false.

### 22. Moving another block past a block, or undoing its deletion, loses its output (low)
- Edit.md, all run: select the "Two:" section, Backspace, ⌘Z: block two is back without its output. Move block one down
  past block three with ⌥↓: three loses its output, the moved block keeps its own. Jupyter and VS Code keep outputs
  through undo and cell moves.
- Repro:
  ```
  $C call openNote '"Edit.md"'; $C run run-code-all
  $C select $(off 'Two:') $(off 'Three:'); $C press Backspace; $C press Mod+z; outs      # print("two") => Run | Restart
  runb 'print("two")'
  $C select $(off '```python
print("one")') $(( $(off 'print("one")') + 16 )); $C press Alt+ArrowDown --repeat 7; outs   # three => Run | Restart
  ```
- Source: `editor/fence-ids.ts`, an id goes with its line's characters; a line deleted and inserted again gets a new one.

### 23. A link in HTML output blanks the output when clicked (low)
- Links.md's output has a table and a link; clicking the link turns the frame into an empty `chrome-error://` page, the
  table gone until the block runs again, and nothing opens outside (`external` lists nothing). Jupyter follows the link
  in a browser tab; VS Code asks to open it.
- Repro:
  ```
  $C call openNote '"Links.md"'; $C eval "document.querySelector('.cm-run__go').click()"
  $C eval "(()=>{const f=document.querySelector('iframe.cm-run__html'),r=f.getBoundingClientRect(),a=f.contentDocument.getElementById('same').getBoundingClientRect();return Math.round(r.left+a.left+a.width/2)+','+Math.round(r.top+a.top+a.height/2)})()"
  $C click <x,y>; $C eval "document.querySelector('iframe.cm-run__html').contentDocument.URL"   # chrome-error://chromewebdata/
  $C external                                                                                    # []
  ```
- Source: the sandboxed `srcdoc` frame lets a link navigate it, the page's CSP (`src/renderer/index.html`, `frame-src
  stone-file:`) refuses where it goes, and nothing hands links to the system browser.

Checked and working: live output for Python; stdout and stderr coloured; 5000 lines in a capped pane; a `\r` progress
line; a 200 kB line wrapped; the 400 kB limit's note and tail (173); a last value and a dict printed; Python notebook
tracebacks naming the block by its chip and the right lines (169); syntax errors with a caret; Node's error with the
line and a caret; line numbers right for one-shot Python, JavaScript, TypeScript, Ruby, bash and C; Run all stopping at
a failure, the rest "Not run, since a block before it failed" and not run (541); `display()` of HTML, SVG and PNG, a
matplotlib figure left open, `plt.show()` twice with text between, a DataFrame as a table, an 80-row table scrolling at
600 px, scripts in HTML not run (97); frames and figures following a theme change; outputs kept through closing and
reopening a note, through a change on disk (with the stale chip) and lines added above on disk (540); a block copied
with ⇧⌥↓ starting empty; Diagram on Java statements and its replacement; all twelve program figures, Mermaid and `svg`
drawn in the editor in both themes and in the PDF; broken program figures with their line, source and help link.
Outputs not surviving a relaunch is the design ("Nothing is written back into the note"), not reported.
