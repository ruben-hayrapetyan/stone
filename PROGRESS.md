# Progress

## Status

| Item | State |
| --- | --- |
| Terminal control (`stone-ctl`) | Done 2026-11-30: 33 unit tests, 14 scenarios against the real app |
| Usability audit against VS Code | Next |

## Decisions

1. **Work happens only on the fork** (2026-11-30). Changes are pushed to `origin`
   (ruben-hayrapetyan/stone); `upstream` (DevoidSloth/stone) is pull-only, and its push URL is disabled in the
   local clone so a mistaken push fails.
2. **Friday's working protocol, with tests strictly first** (2026-11-30). Plan, wait for OK, write the tests and
   watch them fail, build, check, commit, stop. Taken from Friday's PROMPT.md (sections 3, 4 and 8) and written
   into CLAUDE.md.
3. **Vitest for tests** (2026-11-30, approved). `tests/unit` runs in `npm run check`; `tests/ui` drives the real
   app and runs with `npm run test:ui`, one file at a time.
4. **Terminal control lives inside the app, switched on only by `STONE_CONTROL_DIR`** (2026-11-30). Friday
   generates its CLI from a command registry over HTTP; Stone has no server, so main opens a loopback socket
   with a token instead, and drives its own window through the in-process debugger (`webContents.debugger`)
   rather than an external Playwright. Reasons: one channel for page, input and native parts; focus emulation
   stays on for the window's life; no debugging port open to other processes.
5. **Headless on macOS means invisible, not windowless** (2026-11-30). The window is shown inactive at opacity
   0, click-through and always on top, with the dock icon hidden and Chromium's background throttling off.
   An offscreen-rendered window would break HTML drag and drop, which the audit needs.
6. **A controlled app never registers `stone://`, the global capture shortcut or the menu-bar icon**, and logs
   native dialogs, popup menus, `openExternal` and Finder reveals instead of performing them (2026-11-30).
   Copying still writes the real system clipboard.
7. **Page calls go through `Runtime.evaluate`, not `executeJavaScript`** (2026-11-30). The first build awaited a
   debugger command before the window had a renderer, which never answers; the window never loaded. Domains
   are now enabled on `dom-ready`.

## Friction log

What is clunky in Stone compared with VS Code. Each entry becomes a failing test before it is fixed.

_Empty until the audit runs._

## Open questions

_None._
