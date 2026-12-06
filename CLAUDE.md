# Stone

Notes over plain markdown files, with runnable code blocks and program figures. Electron, React, CodeMirror 6,
zustand.

- **PROGRESS.md is the log**: numbered decisions with reasons, the friction log, open questions. **features.md**
  is the backlog. Read both, and this file, at the start of every session.
- Work only on the fork: push to `origin` (ruben-hayrapetyan/stone), never to `upstream` (DevoidSloth/stone).

## Run

```sh
npm install
npm run dev          # development, with hot reload
npm run build        # bundle main, preload and renderer into out/
npm run typecheck    # tsc over main, preload and renderer
npm test             # unit tests (Vitest, tests/unit)
npm run test:ui      # scenarios that drive the real app headless (tests/ui)
npm run check        # typecheck, token check and unit tests; must be green before a commit
npm run check:remote    # the same on the Linux box, through remote-run
npm run test:ui:remote  # the UI scenarios on the Linux box, under a virtual display
npm run ctl -- help  # stone-ctl: drive a headless copy of Stone from the terminal
```

`stone-ctl launch` starts Stone with a throwaway settings folder and vault, invisible and click-through, so
it never meets the user's own Stone. `snapshot` lists what is on screen with references (`e12`); `click`,
`type`, `press` and `drag` send real input; `run` and `call` go through the command registry and the store;
`shot` saves a PNG. Every action reports the toasts, errors and dialogs it caused. Use it for UI scenarios
and for checking a UI change by hand. The code is `src/main/control/`, `src/renderer/src/control/` and
`scripts/stone-ctl.mjs`.

## How we work

1. **Plan first.** Write a short plan (files, functions, the tests that will prove it) and wait for an OK
   before writing code.
2. **Tests first, always.** Nothing is fixed or built without a test written before it, run, and seen to fail.
   - A bug: write a test that reproduces it and watch it fail for the reason the bug describes. Then fix it and
     watch the test pass. The test stays forever.
   - A feature: write tests that describe the behaviour, watch them fail, then build it.
   - UI behaviour that a unit test can't reach gets a scripted scenario that drives the real app.
3. Run the full check and report honestly, including anything skipped or failing.
4. Commit with a message that says what changed and what tests it. Push to `origin` only.
5. **Stop.** Don't start the next item until told.

When a requirement is ambiguous or seems wrong, ask rather than guess, and record the answer in PROGRESS.md.
Keep reports short: decisions and surprises, not routine code.

## Testing rules

- Tests read as examples, and their names state the behaviour.
- Pure logic (`src/shared`, editor helpers) gets unit tests.
- Vault and file operations are tested against a temporary folder, never a real vault.
- UI flows run against a throwaway vault and a throwaway settings folder, never the user's own.
- No network in tests. Use fakes and recorded responses.
- Tests are meant to be bulletproof: expected and edge cases, plus random suites with fast-check
  (`*.property.test.ts`, or a `describe('…, for any …')` block). Modules listed in `FULLY_COVERED` in
  `vitest.config.ts` must stay at 100% coverage, and `npm run check` enforces it. The example tests alone must
  reach that coverage; random suites add breadth.
- Put logic in a pure module on that list, and keep Electron-only code a thin layer that `tests/ui` scenarios
  cover.
- Run the full suite before saying something is done.

## Style

- Names explain the code. Short functions with one job. TypeScript strict.
- Comments only say why, in plain sentences. Never restate the code; no banners or emoji; no filler such as
  "robust", "seamlessly", "leverage", "comprehensive", "ensure that".
- New files stay under about 400 lines. Don't grow an already large file (`store.ts`, `Sidebar.tsx`) when a new
  module fits better.
- No speculative options and no interfaces with one implementation. New dependencies need approval.
