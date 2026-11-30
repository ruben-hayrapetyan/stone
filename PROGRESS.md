# Progress

## Status

| Item | State |
| --- | --- |
| Terminal control (`stone-ctl`) | Planned, waiting for OK |
| Usability audit against VS Code | Waiting on terminal control |

## Decisions

1. **Work happens only on the fork** (2026-11-30). Changes are pushed to `origin`
   (ruben-hayrapetyan/stone); `upstream` (DevoidSloth/stone) is pull-only, and its push URL is disabled in the
   local clone so a mistaken push fails.
2. **Friday's working protocol, with tests strictly first** (2026-11-30). Plan, wait for OK, write the tests and
   watch them fail, build, check, commit, stop. Taken from Friday's PROMPT.md (sections 3, 4 and 8) and written
   into CLAUDE.md.

## Friction log

What is clunky in Stone compared with VS Code. Each entry becomes a failing test before it is fixed.

_Empty until the audit runs._

## Open questions

_None._
