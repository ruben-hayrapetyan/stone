# Usability audit, 2026-12-11

The second audit, of what was built after the first (2026-11-30): Stone compared with VS Code and with its own
decisions, run headless through `stone-ctl` by four auditors in parallel, one area each:

- `run.md`: running code, input, output, the Problems panel and language servers (25 findings).
- `git.md`: Git, the gutter, comparing versions, version history, conflicts and CRLF notes (21).
- `tools.md`: find and replace, notifications, themes, the start page, keys, chords and the menu (25).
- `shell.md`: the terminal, the file tree's selection, vault settings and the window's panels (22).

93 findings: 9 high, 47 medium, 37 low. Each was seen in the running app, except those marked (code), and lists
the `stone-ctl` commands that reproduce it. `<audit>/` stands for the auditor's working folder; screenshots were
not committed. `fixtures/` holds the scripts that build the running-code notes and the Git vault, and two helpers
the running-code repros use (`bar.mjs` reads a block's run bar, `coords.mjs` finds a character on screen).

The ranked list, with what was fixed where, is the friction log in PROGRESS.md ("Second audit"). A finding is
confirmed when its fix starts: each gets a test that fails for the reason it describes before anything changes.
