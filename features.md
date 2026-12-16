# Features to add

What VS Code has that Stone doesn't, and that would suit Stone, ordered by how
well each one fits a notes app where code runs inside the notes.

Already covered, so not listed: the command palette, quick open, rebindable
keys, Vim mode, splits, preview tabs, outline, vault-wide search and replace
with regex, themes, plugins, version history, renaming a note with its links,
backlinks, notebook sessions and folder breadcrumbs.

## Tier 1: big wins that fit Stone well

- [x] **Multiple cursors.** `allowMultipleSelections` is never turned on in
  `Editor.tsx`, so Cmd+D, Alt+click, Cmd+Shift+L and box selection all fall
  back to a single cursor. Probably the cheapest high-value fix on the list.
- [x] **Problems panel and squiggles.** Broken `[[links]]`, embeds whose
  `#Heading` or `^block` no longer exists, bad frontmatter (such as unquoted
  `17:00`), unparseable task dates and failing query blocks. Show them as
  underlines in the editor, plus a panel listing all of them across the vault.
- [x] **Hover previews.** Hovering a `[[wikilink]]` shows the note in a small
  popup; hovering a heading link shows that section.
- [x] **Rich output from code blocks.** Output is text only today. Images
  (matplotlib), HTML, tables and SVG would make notebooks really useful.
- [x] **Input for running programs.** stdin is closed in `run-code.ts`, so
  anything that calls `input()` or `Scanner` can't be used.
- [x] **A built-in terminal** (decision 104). A panel that opens in the vault
  folder, or in the note's folder.
- [x] **Git, read only** (decision 98). The branch in the status bar,
  changed-line markers against the last commit, and comparing a note with its
  last commit. No Git interface: no staging, committing, pushing or blame.
- [x] **More from language servers** (decision 100): go to definition, find
  references, rename, quick fixes and formatting. Completion, hover,
  signatures and errors were decision 90.
- [x] **Diff view.** The Versions panel lists old versions but can't compare
  them. Add "compare with current", restoring part of a version, and comparing
  any two notes.
- [ ] ~~**Richer plugins.**~~ Declined (decision 103): plugins keep to
  commands, events and notes, with no interface of their own.

## Tier 2: editor features people will notice are missing

- [x] **Go to a heading**, Cmd+Shift+O style, plus heading search across the
  whole vault like Cmd+T. Quick open doesn't support the `@`, `#` or `:`
  prefixes.
- [x] **Editor commands in the palette.** Go to line, toggle comment,
  duplicate line and similar keys exist in CodeMirror but can't be found in the
  palette. Sort lines, join lines and change case aren't there at all.
- [x] **Your own snippets**: a short prefix that expands into text with
  `$1`/`$2` tab stops. Note templates only work for whole notes.
- [x] **Sticky scroll.** Keep the current heading, or the header of the code
  block you're in, pinned at the top while scrolling.
- [x] **A scrollbar overview or minimap** showing search hits, headings and
  problems.
- [x] **A status bar** with word count, cursor position, Vim
  mode, whether a code session is running, and the git branch.
- [x] **Fold and unfold everything**, and folding for code blocks and list
  items, not only headings.
- [x] **Better split layouts.** Today it's at most 3 panes side by side
  (`MAX_PANES = 3`). Add top and bottom splits, grids and more panes.
- [x] **Tab conveniences**: reopen a closed tab (Cmd+Shift+T), Ctrl+Tab to
  switch to recent tabs, pinned tabs, and an "open editors" list.
- [x] **Zen mode**: hide everything except the text, full screen.
- [x] **Recent vaults**: a list for switching between vaults. Today there's
  only "Open folder…".
- [x] **Searchable settings**, a settings file you can edit as text, and
  settings per vault versus for the whole app (decisions 40, 79 and 84).
- [x] **Better replace**: preview each match and replace them one at a time.
  Today it's only "Replace all".
- [x] **Recently used commands first** in the command palette.

## Tier 3: code-block features

- [x] **Real language servers for code blocks**: completion based on types,
  docs on hover, function signature help and real errors. The current
  suggestions just read names off the source.
- [x] **Formatting code blocks** with a command you configure (prettier,
  black, gofmt), like the runner commands.
- [x] **A variables panel** showing what the notebook session holds right now:
  names, types and values.
- [x] **Opening and editing non-markdown files** such as `.py`, `.json`,
  `.csv` and `.txt` in the vault. Right now only `.md` files are indexed.
- [ ] ~~**AI suggestions as you type**~~: Copilot-style grey suggestion text, and
  editing a selection in place with Claude without opening the dialog. The
  in-place edit is done (decision 86); the grey suggestions are dropped, at the
  user's word on 2026-12-09 ("don't worry about gray ai", decision 136).
- [x] **Coloured bracket pairs and indent guides** inside code blocks.
- [x] **Brackets and quotes as VS Code types them**: closing per language,
  wrapping a selection (Markdown's marks too, so `**` bolds it), Backspace,
  Go to Bracket and Select to Bracket.
- [x] **A debugger** that steps through a code block with breakpoints. A big
  job, and less needed given the `algo` figures.
- [x] **Running code on another machine** over SSH.

## Tier 4: smaller

- [x] Previewing a theme before choosing it, and high-contrast themes, dark and light (decisions 105, 106).
- [x] A list of past notifications (decision 102).
- [x] A start page in place of "Nothing open": ways to start, recent notes, today's tasks and starred notes (decision 108).
- [x] Find inside a selection, and replacing while keeping capitalisation (decision 101).
- [ ] Commands to switch to the next or previous terminal and to clear one, as VS Code's (found by the second
  audit, shell 22; the keyboard reach it also found is decision 175). Not started: it would be new.

## Answered questions, 2026-12-13

The user answered every open question in PROGRESS.md; each answer is recorded under its question there. In the
order they will be done, the riskiest first:

**Batch E, safety and privacy**
- [x] Library folders are named only in the app's settings, never by a vault's own.
- [x] A note exported as HTML is a folder: the page, and the files it shows or links beside it, linked relatively.
- [x] The vault's regex search runs in a worker, stopped after a few seconds with a message.
- [x] A note that is not UTF-8 is read-only with a notice, left out of link rewrites, and converted on request.

**Batch F, links and reading**
- [x] Heading links compare headings with `#`, `:`, `|`, `^` and the like dropped, as Obsidian does.
- [x] A stray `%` in a link's path is taken as written, by every reader.
- [x] A picture path without a leading slash is read from the note's folder, then from the vault's root.
- [x] A link to a canvas opens the board, and Go to file lists boards.
- [x] `<!-- -->` is an aside: its links, tags and tasks do not count.
- [x] Problems checks markdown links as it checks wikilinks.
- [x] `#Home` and `#home` are one tag, listed under the most-used spelling and renamed together.
- [x] Setext headings are read, and drawn only once their underline is finished.
- [x] Lists and tasks inside quotes and callouts are drawn and counted.

**Batch G, tasks, search and counts**
- [x] A cancelled task is left out of a note's whole.
- [x] Obsidian Tasks repeat rules: weekday names, "on the 1st" or "on the last", and "when done".
- [x] Search takes `-word` as "without", and a query of only spaces searches.
- [x] The word count leaves comments out.

**Batch H, import and clip**
- [x] Links whose note was renamed on import lead to the imported note.
- [x] `data:` pictures in a clipped or imported page are written to the attachments folder.
- [x] Notion: HTML properties as frontmatter, properties read only in a database's folder, dates as `2026-12-01`.
- [x] Evernote: a web clip's `<source-url>` kept as `source:`.
- [x] Clips: video iframes from known hosts as links, heading permalinks dropped, markdown characters escaped
  where they would turn into formatting.

**Batch I, views, canvas, trash and rename**
- [x] Views name notes by file, the `title` property unchanged.
- [x] A timeline setting picks the date property that places notes.
- [x] A canvas text card is drawn as markdown.
- [x] The trash shows the folder each note came from.
- [x] Renaming from the title changes a first heading that matched the old name.

**Batch J, code**
- [x] A command "Stop showing Git for this vault".
- [x] Blocks of a language with no notebook session are each their own document to a language server.
- [x] A JavaScript block that uses `require` without defining it gets one.
- [x] A running shell block in a notebook takes typed input.
- [x] The status bar's branch item has a right-click menu holding "Stop showing Git for this vault" (answered
  2026-12-14).

**Not yet planned, from the fourth audit (2026-12-15)**
- [ ] A line of a traceback or a compiler error that names a block and a line (`<block 2>`, line 5; `main.c:3:5`)
  moves the caret there when clicked, as VS Code's notebooks do (figures-outputs 18; decision 687 did the rest).

## Left out on purpose

Remote containers, test runners, port forwarding, Emmet and run
configurations. They suit VS Code and don't fit Stone. Also turned down
(decision 94): syncing settings between machines and profiles, a screen-reader
mode, other interface languages, and editing a note with someone else live.
