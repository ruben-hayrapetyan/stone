# Usability audit, 2026-12-14 (the fourth)

The fourth audit, run the evening after the third's items were all fixed: Stone compared with VS Code, Obsidian and
Jupyter and with its own decisions, run headless through `stone-ctl` by four auditors in parallel, one area each:

- `tabs-windows.md`: tabs, splits, windows and navigation: preview and kept tabs, history, where a note opens, the
  same note in two splits, restore after relaunch, a second window, boards and documents in tabs (19 findings).
- `settings-keys.md`: settings, themes, key bindings, menus and keyboard-only use: focus, F6 regions, Escape,
  accessible names and contrast (22).
- `figures-outputs.md`: what code blocks produce: plain and rich output, figures and Mermaid diagrams, outputs
  through edits, splits and exports, fast output (23).
- `long-sessions.md`: long sessions and large vaults: a 5,000-note vault, bursts of outside changes, renames and
  moves, vault switches, memory kept for a window's life, typing in very long notes (15).

79 findings: 7 high, 42 medium, 30 low. Each was seen in the running app, except those marked (code), and lists the
`stone-ctl` commands that reproduce it. `<audit>/` stands for the auditor's working folder; screenshots were not
committed. `fixtures/<area>/` holds the scripts that build each area's vault and the helpers its repros use. The
long-sessions times were taken on a Mac other work held at a load average of 7 to 10.

The ranked list, with what was fixed where, is the friction log in PROGRESS.md ("Fourth audit"). A finding is
confirmed when its fix starts: each gets a test that fails for the reason it describes before anything changes.
