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
8. **A headless Stone is an accessory app from before launch finishes** (2026-11-30). Hiding the Dock icon once
   ready left it bouncing in the Dock on every launch; `setActivationPolicy('accessory')` in
   `will-finish-launching` means it never gets one (`tests/ui/dock.test.ts` watches the app's type through
   `lsappinfo` during launch). A copy of the Electron bundle with `LSUIElement` was tried first and dropped:
   macOS stalled launches and exits of the freshly copied bundle, leaving processes that held session locks.
   Its clone may remain at `node_modules/.cache/stone-ctl` and can be deleted.

## Friction log

What is clunky in Stone compared with VS Code. Each entry becomes a failing test before it is fixed.

The goal, in the user's words (2026-11-30): VS Code and apps like it have **navigation, tabs, files and the
app itself** down, and Stone doesn't. The basics should feel finished before new features are added, so the
log is grouped by those four areas, worst first.

_Empty until the audit runs._

## Open questions

_None._
