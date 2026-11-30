# Usability audit, 2026-11-30

Stone compared with VS Code, run headless through `stone-ctl` by four auditors in parallel, one area each:
`files.md` (creating, renaming, moving, deleting), `nav.md` (tabs, splits, quick open, palette, search),
`app.md` (vaults, settings, keybindings, panels, errors, trash, versions, window), `editor.md`.

Every finding was observed in the running app and lists the `stone-ctl` commands that reproduce it, against
a small fixture vault the auditor built (described at the top of each file). `<audit>/` in a path stands for
the auditors' working folder; their screenshots (`<audit>/shots/*.png`) were not committed.

The ranked, de-duplicated list is the friction log in PROGRESS.md.
