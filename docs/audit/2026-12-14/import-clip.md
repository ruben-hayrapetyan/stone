# Stone usability audit: bringing content in (imports and the web clipper, vs Obsidian's importer)

Audited 2026-12-14 against the working tree (786883f), headless through `stone-ctl` (`--no-build`, the last build).
Imports run through the app's own `window.stone.importer.run`, with the folder or file picker answered by `dialogs`,
and once from Settings › Import and export; clips are posted to the app's clipper on 127.0.0.1 exactly as the
bookmarklet posts them (`{title, url, base, html}` with the token). No conversion code was run outside the app.

Fixtures, built by `<audit>/build-fixtures.py` (Python, no network) under `<audit>/fixtures`; the target vault
`<audit>/vault` holds its own `Ideas.md` and `Projects/Website.md`.
- `obsidian/`: an Obsidian vault. `Home.md` links `[[Ideas]]`, `[[Projects/Website]]`, `[[Archive/Website]]`,
  `[[Q&A: setup]]`, and by markdown `[ideas](Ideas.md)`, `[website](Projects/Website.md)`,
  `[setup](Q%26A%3A%20setup.md)`, `[todo list](todo.txt)`; embeds `![[diagram.png]]`, `![photo](attachments/photo%20one.png)`.
  `Daily/2024-01-02.md` links `[site](Projects/Website.md)` (Obsidian's "absolute path in vault") and
  `[site](../Projects/Website.md)`. Also `Q&A: setup.md`, `todo.txt` beside `todo.md`, `Plan.canvas`, `.obsidian/`.
- `obsidian-parens/` (`![](img/Screenshot%20(2).png)`), `obsidian-assets/` (`![](<assets/angle two.png>)`,
  `![chart](assets/titled2.png "The chart")`), `obsidian-table/` (`| [[Projects/Website]] | live |`),
  `md-code-data/` (a fenced code block holding a 2 KB `data:` picture), `obsidian2/` (a symlinked folder and a
  symlinked note), `unreadable/` (five notes and two PDFs with mode 000, one readable note).
- `notion-md/`: Notion's markdown export with 32-character hashes: `Home`, `Budget (2024)` (a callout and a picture
  in its folder), `.NET migration`, and a database `Home/Tasks` (`Tasks <hash>.csv`) whose pages `Fix bug`
  (`Status: Done`, `Due: December 1, 2026 14:00`, `Done?: Yes`, `Assignee`, `Tags`) and `Write docs`
  (`Status`, `Estimate (h): 3`, `Due: Dec 4, 2026`, `Owner`). `notion-same/`: two "Meeting notes" pages, each with a
  subpage "Agenda".
- `notion-html/`, `notion-html2/`, `notion-db-html/`: Notion's HTML export, pages written as Notion writes them
  (`<table class="properties">` with icon `<th>`s, `figure.callout`, `figure.link-to-page`, page icons, a toggle
  heading, a `collection-content` table). Properties include `# Guests`, a relation `Project`, `Due` at `14:00`,
  `% Complete`.
- `evernote/export.enex`: five notes written as Evernote writes them, each note's content starting with
  `<?xml …?>` and `<!DOCTYPE en-note …>` inside its CDATA: `Voice memo` (an `audio/x-m4a` and a `.docx` resource
  with no file name), `.NET notes`, `Indented` (a line starting with four `&nbsp;`), `Code` (an `-en-codeblock`),
  `Q1/Q2 plan: draft`. With `--large`, `large.enex`: 300 notes of a 400 KB picture each, 162 MB.
- `html-folder/`: `Article.html` with its `Article_files/` (css, js, a picture, an advert frame), `Legacy.html`
  (XHTML), `Latin.html` (Windows-1252), `Windows note.txt` (UTF-16). `html-site/`: three pages linking each other.
- `clips/*.html`: pages posted to the clipper.

```
cd /Users/rubenhayrapetyan/Downloads/Code/stone          # bash
A=<audit>; export STONE_CTL_DIR=$A/session
C="node scripts/stone-ctl.mjs"
python3 -I $A/build-fixtures.py $A
$C launch --fresh --no-build --vault $A/vault \
  --settings '{"clipperEnabled":true,"clipperPort":48731,"clipperToken":"audit-token"}'
imp()  { $C dialogs --answer "\"$A/fixtures/$2\""; $C eval "window.stone.importer.run('$1', '$3')"; }
clip() { VAULT=$A/vault node $A/clip.mjs "$1" "$A/fixtures/clips/$2.html" $3; }   # prints the note written
```
Settings' buttons call the same `importer.run(kind, 'Imported/<Label>')`. Screenshots are in `<audit>/shots`.

Counts: 5 high, 16 medium, 6 low.

---

### 1. Every Evernote note starts with a stray `<?xml …?>` line
- Severity: high
- Stone: Evernote writes each note's content as `<?xml version="1.0" encoding="UTF-8" standalone="no"?>`, a
  doctype, then `<en-note>`, all inside the CDATA. The doctype goes; the declaration comes in as each note's first
  paragraph, escaped: `\<?xml version="1.0" encoding="UTF-8" standalone="no"?>`. All five notes of `export.enex`
  have it, and all 300 of the large export. A saved XHTML page imported from a folder (`Legacy.html`) gets the
  same line.
- Expected: the note opens on its first words, as from Obsidian's importer. Stone's Evernote UI tests put `<?xml`
  only at the top of the file, never in a note's content, so none of them meets it.
- Repro:
  ```
  imp evernote evernote/export.enex Imported/Evernote
  grep -c '?xml' $A/vault/Imported/Evernote/*.md          # 1 in each
  imp markdown html-folder Imported/HTML; cat $A/vault/Imported/HTML/Legacy.md
  ```
- Source: `enex-notes.ts:101` strips only the CDATA markers; `text-escapes.ts:30` reads `<?` as no tag, so its
  `<` is held as text and escaped at the end as a processing instruction.

### 2. A Notion page whose title starts with a dot is not imported, nor its subpages, and nothing says so
- Severity: high
- Stone: The page `.NET migration <hash>.md` is passed over: "imported: 4", no warning, and Home's link to it comes
  in as `[[.NET migration]]`, which leads to no note. The folder walk passes over every file and folder whose name
  starts with a dot, so a page so titled goes, with the folder holding its subpages and pictures. Evernote's
  `.NET notes`, by contrast, is written as `.NET notes.md` and Stone lists it.
- Expected: decision 342 leaves out the old app's hidden folders, `.obsidian` and `.trash`. Notion has no hidden
  pages; at the least the import should say what it left.
- Repro: `imp notion notion-md Imported/Notion; find $A/vault/Imported/Notion; cat $A/vault/Imported/Notion/Home.md`
- Source: `import.ts:60`.

### 3. A page or text file not saved as UTF-8 comes in garbled for good
- Severity: high
- Stone: `Latin.html`, which declares `charset=windows-1252`, comes in as `Caf� cr�me � na�ve r�sum�`.
  `Windows note.txt`, UTF-16 with a byte-order mark as Notepad saves "Unicode", comes in as replacement characters
  with a NUL byte between every letter. The note is written as UTF-8, so decision 481's "Convert to UTF-8" no longer
  applies: the letters are gone from the vault.
- Expected: decision 481 reads such a file as UTF-16 by its byte-order mark and as Windows-1252 otherwise
  (`src/main/vault/legacy-text.ts`); a page's own `<meta charset>` says which. Browsers honour it.
- Repro: `imp markdown html-folder Imported/HTML; cat "$A/vault/Imported/HTML/Latin.md"; od -c "$A/vault/Imported/HTML/Windows note.md" | head -3`
- Source: `import.ts:235` reads every file as `utf8`.

### 4. A Notion property named with `%`, `@`, `[` and the like breaks the page's frontmatter; one named with `#` is lost
- Severity: high
- Stone: From the HTML export, a database page with a "% Complete" rollup gets `%-complete: 50%`. YAML reads no plain
  key that starts with `%`, so the frontmatter doesn't parse: the note shows "1 problem" ("The frontmatter does not
  parse: end of the stream or a document separator is expected"), and none of the page's properties can be read.
  A number property "# Guests" becomes `#-guests: '4'`, which YAML reads as a comment. The property is dropped
  without a word: the chips show status, project, due, link, tags and done.
- Expected: decision 345 quotes values as the properties panel does so that no value breaks the frontmatter. Names
  need the same care.
- Repro:
  ```
  imp notion notion-html2 Imported/NotionHTML2
  head -5 "$A/vault/Imported/NotionHTML2/Home/Tasks/Ship it.md"
  $C call openNote '"Imported/NotionHTML2/Home/Tasks/Ship it.md"'; $C snapshot | grep problem
  imp notion notion-html Imported/NotionHTML; head -4 "$A/vault/Imported/NotionHTML/Home/Tasks/Fix bug.md"
  ```
- Source: `notion-properties.ts:11` lower-cases the name and turns its spaces into dashes, nothing more;
  `notion-page.ts:25` passes any `<th>` text.

### 5. A link the import rewrites inside a table splits the row
- Severity: high
- Stone: The importers write a link to an imported note as `[[path|text]]`, and inside a table row that `|` ends
  the cell. A Notion page holding a database as an inline table comes in as
  `| [[Imported/NotionDB/Projects/Tasks/Fix bug|Fix bug]] | Done |`. It is drawn in three columns,
  `[[Imported/…/Fix bug` | `Fix bug]]` | `Done`: the link is broken and Status sits under no heading. An Obsidian
  table holding `[[Projects/Website]]` gets the same: `| [[Imported/Table/Projects/Website|Projects/Website]] | live |`.
  Evernote's links between notes are written the same way (code).
- Expected: Obsidian writes a link's `|` inside a table as `\|`. A link written into a row needs the same.
- Repro:
  ```
  imp notion notion-db-html Imported/NotionDB; cat $A/vault/Imported/NotionDB/Projects.md
  $C call openNote '"Imported/NotionDB/Projects.md"'; $C shot x.png --target 'css=.cm-content'
  imp markdown obsidian-table Imported/Table; cat $A/vault/Imported/Table/Index.md
  ```
- Source: `import-paths.ts:45` and `:82`, `enex-links.ts:17`.

### 6. Links to a Notion page with parentheses in its title, and its pictures, still point into the export
- Severity: medium
- Stone: Notion leaves the parentheses of a page "Budget (2024)" as they are in its address,
  `Budget%20(2024)%20<hash>.md` (`.html` from the HTML export). Home's link stays
  `[Budget (2024)](Budget%20(2024)%20<hash>.md)`, and following it makes a new, empty note
  `Budget (2024) 2222…2222.md` beside the imported one. The page's picture stays
  `![](Budget%20(2024)%20<hash>/chart.png)` and shows "Missing: Budget%20(2024)%20…/chart.png", though `chart.png`
  was copied into Attachments. The HTML export gives the same link and the same linked picture.
- Expected: decisions 340, 349 and 397: links and pictures lead to where the import put the page and the file.
- Repro:
  ```
  imp notion notion-md Imported/Notion; cat "$A/vault/Imported/Notion/Budget (2024).md"
  $C call openNote '"Imported/Notion/Home.md"'; $C snapshot --root 'css=.cm-content'
  $C click <ref of "Budget (2024)">; $C state activeRelPath      # ".../Budget (2024) 2222…2222.md", a new note
  ```
- Source: `import-paths.ts:67` and `import-assets.ts:12` end an address at its first `)`.

### 7. Markdown links between imported notes are left as written
- Severity: medium
- Stone: Only `[[links]]` and Notion's page links are pointed at where their notes went.
  - From Obsidian with "Use [[Wikilinks]]" off, `Daily/2024-01-02.md`'s `[site](Projects/Website.md)` is looked
    for beside the note, then from the vault's root, and opens the vault's own `Projects/Website.md` ("# Website
    (vault own)").
  - Imported a second time, `Home 2.md`'s wikilinks lead to `Ideas 2` and `Website 2` (decision 498), but its
    `[ideas](Ideas.md)` and `[website](Projects/Website.md)` lead to the first import's notes.
  - `[setup](Q%26A%3A%20setup.md)` leads nowhere: the note was written as `Q&A setup`.
  - From a folder of HTML pages, `[the install guide](guide/install.html)` still names the `.html`, and following it
    says "Stone opens pictures, films, sounds and PDFs, and not "install.html"."
- Expected: decisions 346 and 498, applied to markdown links as well. Obsidian keeps both kinds of link right.
- Repro:
  ```
  imp markdown obsidian Imported/Markdown; imp markdown obsidian Imported/Markdown
  sed -n 6,7p "$A/vault/Imported/Markdown/Home 2.md"
  $C call openNote '"Imported/Markdown/Daily/2024-01-02.md"'; $C snapshot --root 'css=.cm-content'
  $C click <first "site">; $C doc | head -2                         # "# Website (vault own)"
  imp markdown html-site Imported/Site; $C call openNote '"Imported/Site/index.md"'; $C click <"the install guide">
  ```

### 8. A picture link in angle brackets, with a title, or with parentheses in its path isn't pointed at its file
- Severity: medium
- Stone: In a folder import, `![](<assets/angle two.png>)`, `![chart](assets/titled2.png "The chart")` and
  `![](img/Screenshot%20(2).png)` stay as written. Each file is copied into Attachments, but each picture shows
  "Missing: …". `![](img/Screenshot%203.png)` beside them is relinked. A folder named `attachments` is found anyway
  on a Mac, through the disk's case-blindness, and on Linux would not be. Stone draws all three forms itself
  (decision 292).
- Repro: `imp markdown obsidian-assets Imported/Assets; imp markdown obsidian-parens Imported/Parens`, then
  `$C call openNote '"Imported/Assets/Pictures2.md"'` and `$C shot x.png --target 'css=.cm-content'`.
- Source: `import-assets.ts:12`.

### 9. Notion's property block ends at the first property name with a `?`, a bracket or an accent in it
- Severity: medium
- Stone: In the markdown export, `Done?: Yes` ends the block. `Fix bug.md` gets `status` and `due` as frontmatter
  and keeps `Done?: Yes`, `Assignee: Ann Lee` and `Tags: Big idea, Work` as body text. `Estimate (h): 3` does the same
  to `Due` and `Owner` in `Write docs.md`. Names such as "Créé le", "No." or "Owner/Team" stop it too (code). The
  HTML export reads any name (and see 4).
- Expected: decisions 345 and 501: a database page's properties come in as frontmatter.
- Repro: `imp notion notion-md Imported/Notion; head -12 "$A/vault/Imported/Notion/Home/Tasks/Fix bug.md"`
- Source: `import.ts:99`.

### 10. A Notion date with a 24-hour time comes in as words
- Severity: medium
- Stone: `Due: December 1, 2026 14:00` is how Notion writes a date whose property is set to 24-hour time. Both
  exports bring it in as `due: December 1, 2026 14:00`, while `December 3, 2026` beside it becomes `2026-12-03`.
- Expected: decision 502: Notion's date forms "with or without a time" become dates, here `2026-12-01T14:00`.
- Repro: `imp notion notion-md Imported/Notion; imp notion notion-html Imported/NotionHTML; grep -h due: -r $A/vault/Imported/Notion*`
- Source: `notion-properties.ts:20` reads a time only with am or pm.

### 11. A Notion relation comes in as plain words
- Severity: medium
- Stone: In the HTML export, the relation `Project` is a link to the page "Budget (2024)". It comes in as
  `project: Budget (2024)`, with no link and no backlink. A files property's link to its file is lost the same way
  (code).
- Expected: a link to where the page went, as Obsidian's Notion importer writes a relation.
- Repro: `imp notion notion-html Imported/NotionHTML; grep project "$A/vault/Imported/NotionHTML/Home/Tasks/Fix bug.md"`
- Source: `notion-page.ts:25` keeps each cell's text.

### 12. Two Notion pages with the same name share one folder
- Severity: medium
- Stone: Two pages "Meeting notes", each with a subpage "Agenda", come in as `Meeting notes.md`,
  `Meeting notes 2.md` and a single folder `Meeting notes/` holding `Agenda.md` and `Agenda 2.md`. The Friday page's
  subpage sits under the Monday page. The links lead to the right notes.
- Expected: decision 342 keeps each page's subpages under it: `Meeting notes 2/Agenda.md`.
- Repro: `imp notion notion-same Imported/Same; find $A/vault/Imported/Same -type f`
- Source: `importedFolders` (`import-paths.ts:20`) names a folder from its own name alone, apart from `writtenNames`.

### 13. A paragraph indented with no-break spaces comes in as code
- Severity: medium
- Stone: A paragraph that starts with four `&nbsp;` comes in behind four spaces. That is how Evernote and Word write
  a Tab, and how many pages indent. Markdown reads four leading spaces as an indented code block:
  `    Indented with the Tab key, holding **bold** and [a link](https://example.com/x).` shows its asterisks and
  brackets as written (`shots/nbsp-indent.png`). Evernote's `Indented.md` does the same. Inside a code block the
  same indent is right.
- Expected: decision 338 fixed this for a page's source indentation ("behind six spaces, which markdown reads as
  code"). A leading no-break space outside `<pre>` needs the same.
- Repro: `clip Indent nbsp-indent2; $C call openNote '"Clippings/Indent.md"'; $C shot x.png --target 'css=.cm-content'`
- Source: `html-entities.ts:53` turns `&nbsp;` into a plain space after `collapseSpaces` has run.

### 14. Bold or italics next to punctuation, with no space, come in as asterisks
- Severity: medium
- Stone: `Read the guide<b>(important)</b>first.` becomes `Read the guide**(important)**first.`,
  `中文<b>「重要」</b>中文` becomes `中文**「重要」**中文`, and `Price<b>$5</b>today.` becomes `Price**$5**today.`
  CommonMark doesn't open emphasis on `**(` after a letter, so the editor shows the asterisks and no bold
  (`shots/bold-punct.png`). Chinese and Japanese pages, written without spaces, lose most of their bold this way.
- Expected: decision 372, formatting survives. Where `**` can't open or close, `<b>…</b>` can, as Stone already
  writes `<u>` and `<sup>`.
- Repro: `clip Bold bold-punct; $C call openNote '"Clippings/Bold.md"'; $C shot x.png --target 'css=.cm-content'`
- Source: `html-inline.ts:20`.

### 15. A table inside a list item, a quote or a callout falls out of it
- Severity: medium
- Stone: `<ol><li>Install the tools:<table>…</table></li><li>Run the build.</li></ol>` puts the table at the margin
  between `1. Install the tools:` and `2. Run the build.`, which ends the list. A table in a `<blockquote>` comes out
  between `>` lines and splits the quote in two. One in a GitHub alert, or in a Notion callout (`Budget (2024).md`
  from the HTML export), comes out under the callout.
- Expected: the table indented under its item, or each row behind `> `, as decisions 337 and 360 keep a quote's
  lists and an item's later blocks.
- Repro: `clip TL table-in-list; clip TQ table-in-quote`
- Source: a table is marked as one line before lists and quotes are written (`markTables`) and becomes rows only at
  the end (`writeTables`, `html-markdown.ts:110`). By then the item's indent and the quote's `> ` have been put
  before that single line only.

### 16. A large `data:` picture stays in the note when its base64 is wrapped, has a charset, or its description has brackets
- Severity: medium
- Stone: None of the clip's three 4.9 KB pictures is written to a file. Each stays a line of some 6,500 characters:
  - wrapped at 76 columns, or ended with the line break Jupyter's HTML export writes, the breaks become `%0A`;
  - `data:image/png;charset=utf-8;base64,…` carries a parameter;
  - `alt="Figure [1] sales"` is escaped to `\[1\]`.
- Expected: decision 499: a picture over a kilobyte is written to the attachments folder and linked.
- Repro: `clip Data data-pictures; awk '{print length}' $A/vault/Clippings/Data.md`
- Source: `data-pictures.ts:12`.

### 17. An Evernote attachment without a file name comes in without an extension, and its link does nothing
- Severity: medium
- Stone: Evernote often stores a voice memo (`audio/x-m4a`) or a Word document without a `<file-name>`. Such files
  come in as `Attachments/Attachment` and `Attachment 2`, linked as `[Attachment](/Attachments/Attachment)`.
  Clicking either does nothing: no toast, nothing opened (`external` is empty). Only six types get an extension.
- Expected: an extension from the file's type (`.m4a`, `.docx`); Stone plays and opens files by their extension
  (decisions 369 and 371).
- Repro: `imp evernote evernote/export.enex Imported/Evernote; $C call openNote '"Imported/Evernote/Voice memo.md"'; $C click <"Attachment">`
- Source: `enex-media.ts:25`.

### 18. A symbolic link in the source is skipped without a word
- Severity: medium
- Stone: A vault with a linked folder `Shared -> ../shared-src` and a linked note `Linked file.md` imports as
  "imported: 1", `Own.md` alone. Its `[[Shared note]]` and `[[Linked file]]` lead nowhere.
- Expected: follow them, as Obsidian reads a linked folder, or say they were left.
- Repro: `imp markdown obsidian2 Imported/Symlinks; find $A/vault/Imported/Symlinks`
- Source: `import.ts:62`: a link's directory entry is neither a folder nor a file.

### 19. A `.txt` file comes in as a note, and takes a name next to the note beside it
- Severity: medium
- Stone: An Obsidian vault's `todo.txt`, an attachment there, becomes the note `todo 2.md` beside `todo.md`. Its line
  `# not a heading, a shell comment` is now a heading, and `[todo list](todo.txt)` leads nowhere. Stone opens `.txt`
  as a text file (decision 83), and a folder import brings a `.csv` in as a file (decision 356).
- Expected: a Markdown import copies `.txt` as a file, as it copies `.csv`.
- Repro: `imp markdown obsidian Imported/Markdown; head "$A/vault/Imported/Markdown/todo 2.md"`
- Source: `import-paths.ts:106`.

### 20. The import names three problems at most, and never says how many it skipped
- Severity: medium
- Stone: Settings › Import notes › Markdown on `unreadable/` shows the toasts "1 note imported into
  Imported/Markdown." (success), "Could not copy scan 1.pdf.", "Could not copy scan 2.pdf." and "Could not read
  Locked 1.md." Locked 2 to 5 are named nowhere, though the result holds all seven warnings and `skipped: 5`.
- Expected: decision 477: exporting the vault names every file it could not copy.
- Repro: `$C press Mod+,`; the Markdown button's ref from `$C snapshot --root 'css=[role=dialog]' | grep '"Markdown"'`;
  `$C dialogs --answer "\"$A/fixtures/unreadable\""; $C click <ref>`.
- Source: `SettingsModal.tsx:507`.

### 21. An import shows no progress, and a second click runs a second import alongside
- Severity: medium
- Stone: Settings › Evernote on the 162 MB export leaves the buttons enabled and shows nothing to say it is running.
  A second click starts another import at once. The two wrote 600 notes (`Scan 000.md` and `Scan 000 2.md`) and
  600 pictures. Export the whole vault runs as a task with a message ("Exporting the vault…", `commands.ts:643`).
- Repro: `python3 -I $A/build-fixtures.py $A --large; $C press Mod+,`; the Evernote button's ref from the snapshot;
  `$C dialogs --answer "\"$A/fixtures/evernote/large.enex\"" --answer "\"$A/fixtures/evernote/large.enex\""`;
  `$C click <ref>; $C click <ref>`, then `ls $A/vault/Imported/Evernote | grep -c Scan` (600).

### 22. A `data:` picture inside a code block is taken out of the code (low)
- Stone: a note teaching inline pictures, its example in a fenced `markdown` block, comes in with the example
  rewritten to `![logo](/Attachments/logo%202026-12-14T03-35-01.png)`, and the example's bytes written to Attachments
  as a picture. Decision 346 accepts that a link's path in code is rewritten. Here the code sample itself is
  replaced. Repro: `imp markdown md-code-data Imported/CodeData; cut -c1-80 $A/vault/Imported/CodeData/Embedding.md`.
  Source: `import.ts:177` runs `picturesAsFiles` over the whole note.

### 23. A saved page's `_files` folder comes in: its scripts and styles as attachments, an advert's frame as a note (low)
- Stone: for `Article.html` saved with `Article_files/`, as a browser's "Save page, complete" writes it, `style.css`
  and `app.js` go into Attachments, and the advert frame becomes the note `Imported/HTML/Article_files/ad-frame.md`
  ("Buy now! Advert."). The page's own picture is right. Repro: `imp markdown html-folder Imported/HTML; ls $A/vault/Attachments; find $A/vault/Imported/HTML`.

### 24. Importing is only in Settings (low)
- Stone: `$C commands | grep -i import` lists nothing, and the File menu has "Export the whole vault" and "Export this
  note as a PDF" but no import. Importing is a row in Settings › Import and export, and the destination is always
  `Imported/<kind>`. Obsidian's Importer is opened from a command.

### 25. A `/` or `:` in a title is dropped without a space (low)
- Stone: clips titled `AC/DC – Wikipedia` and `Either/or: a guide` are written as `ACDC – Wikipedia.md` and
  `Eitheror a guide.md`; Evernote's `Q1/Q2 plan: draft` as `Q1Q2 plan draft.md`. Repro: `clip "AC/DC – Wikipedia" acdc`.

### 26. A Wikipedia clip has `[edit]` under every heading (low)
- Stone: `[[edit](https://en.wikipedia.org/w/index.php?title=Stone&action=edit&section=1)]` is a paragraph after each
  section heading, because Wikipedia now puts its edit link beside the `<h2>`, inside `div.mw-heading`, where
  decision 506's rule for a heading's own link doesn't look. Repro:
  `clip "Stone - Wikipedia" wikipedia https://en.wikipedia.org/wiki/Stone`.

### 27. Notion HTML pages bring their icons in as stray characters (low)
- Stone: Home's icon 🏠 is a paragraph above `# Home`, and links to pages read `📄Fix bug` and
  `[📄Budget (2024)](…)`. A toggle heading comes in as the plain paragraph "Toggle heading". The markdown export of
  the same pages has none of these. Repro: `imp notion notion-html Imported/NotionHTML; cat $A/vault/Imported/NotionHTML/Home.md`.

Checked and working: Evernote checklists (`<en-todo>` and Evernote 10's `--en-checked` lists, nested), Evernote 10
tasks with a due time in their own time zone, a flag and a finished one, placed in their group; Evernote code blocks
with `&nbsp;` indents; `<source-url>` as `source:`; links between Evernote notes; a 162 MB export in about five
seconds; resource file names with folders kept inside Attachments. Notion: callouts from the markdown export, page
links whose titles have no parentheses, the database-folder rule (a plain top page keeps "Goal: …"), tags as a list,
checkbox, status, full and short dates, CSV tables copied and linked. Obsidian: links by path and to renamed notes
(346, 498), embeds of renamed pictures (348), front matter kept, `.obsidian` left out; renaming an imported note or
its folder rewrites the import's links. Clips: escapes of 17 kinds of markdown characters, GitHub alerts, task
lists, a YouTube player as its address and an advert frame dropped, code languages from a wrapper, `colspan`, a
`¶` permalink dropped, ordered lists with `start` and nesting, `&nbsp;` in code, Wikipedia citations, a 3.9 MB page
in two seconds. A note with a byte-order mark keeps its frontmatter. Nothing was written outside the vault.
