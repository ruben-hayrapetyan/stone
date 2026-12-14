# Usability audit, 2026-12-14

The third audit, of the areas the first two read least: Stone compared with Obsidian, Notion and VS Code and with its
own decisions, run headless through `stone-ctl` by four auditors in parallel, one area each:

- `editor.md`: writing in the editor: tables, callouts, tasks, links, headings, footnotes, maths, paste, export and
  the contents block (25 findings).
- `canvas-views.md`: canvas boards, database views and boards, the Properties panel and the trash (25).
- `files-search.md`: the file tree, links through renames and moves, the vault search, tags, the Links panel,
  notebooks and blocks run on their own, and the Git item (18).
- `import-clip.md`: imports from Obsidian, Notion, Evernote and folders of pages, and the web clipper (27).

95 findings: 16 high, 51 medium, 28 low. Each was seen in the running app, except those marked (code), and lists the
`stone-ctl` commands that reproduce it. `<audit>/` stands for the auditor's working folder; screenshots were not
committed. `fixtures/<area>/` holds the scripts that build each area's vault and the helpers its repros use.

The ranked list, with what was fixed where, is the friction log in PROGRESS.md ("Third audit"). A finding is
confirmed when its fix starts: each gets a test that fails for the reason it describes before anything changes.
