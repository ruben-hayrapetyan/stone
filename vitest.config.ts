import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

/**
 * Modules whose logic is pure and must be covered completely by unit tests.
 * Code that only runs inside Electron is covered by the scenarios in tests/ui
 * instead, which coverage can't see; logic is moved out of it into these.
 */
export const FULLY_COVERED = [
  'src/main/control/keys.ts',
  'src/shared/control-geometry.ts',
  'src/renderer/src/control/target.ts',
  'src/renderer/src/control/format.ts',
  'src/main/control/menu.ts',
  'src/main/control/mouse.ts',
  'src/main/control/log-text.ts',
  'src/main/control/events.ts',
  'scripts/lib/failure.mjs',
  'scripts/lib/reply.mjs',
  'scripts/lib/processes.mjs',
  'src/main/flush.ts',
  'src/main/window-slots.ts',
  'src/renderer/src/lib/tab-release.ts',
  'src/renderer/src/lib/run-routes.ts',
  'src/renderer/src/lib/save-failure.ts',
  'src/renderer/src/lib/notification-log.ts',
  'src/renderer/src/lib/line-select.ts',
  'src/renderer/src/lib/link-complete.ts',
  'src/renderer/src/lib/code-indent.ts',
  'src/main/crash-policy.ts',
  'src/main/vault/replace.ts',
  'src/renderer/src/editor/token-scan.ts',
  'src/renderer/src/editor/resume-state.ts',
  'src/renderer/src/lib/retarget.ts',
  'src/main/vault/trash.ts',
  'src/main/settings-file.ts',
  'src/renderer/src/lib/palette-rank.ts',
  'src/renderer/src/lib/save-queue.ts',
  'src/renderer/src/lib/tab-moves.ts',
  'src/renderer/src/lib/note-name.ts',
  'src/renderer/src/lib/tree-label.ts',
  'src/renderer/src/lib/suggest.ts',
  'src/renderer/src/lib/tab-recency.ts',
  'src/renderer/src/lib/note-tree.ts',
  'src/shared/autolink.ts',
  'src/renderer/src/editor/title-line.ts',
  'src/renderer/src/editor/live-lines.ts',
  'src/renderer/src/editor/heading-mark.ts',
  'src/renderer/src/editor/pairs.ts',
  'src/shared/note-excerpt.ts',
  'scripts/lib/install-app.mjs',
  'src/main/update-feed.ts',
  'src/renderer/src/lib/settings-search.ts',
  'src/renderer/src/lib/errors.ts',
  'src/shared/error-text.ts',
  'src/renderer/src/lib/tree-requests.ts',
  'src/renderer/src/lib/tree-drop.ts',
  'src/renderer/src/lib/tree-folders.ts',
  'src/renderer/src/lib/tab-strip.ts',
  'src/renderer/src/lib/pointer-moved.ts',
  'src/renderer/src/lib/workspace.ts',
  'src/main/layouts.ts',
  'src/shared/link-rewrite.ts',
  'src/renderer/src/lib/fuzzy.ts',
  'src/shared/link-lines.ts',
  'src/renderer/src/lib/link-open.ts',
  'src/renderer/src/lib/status-line.ts',
  'src/renderer/src/lib/line-ops.ts',
  'src/renderer/src/lib/md-structure.ts',
  'src/renderer/src/lib/snippets.ts',
  'src/renderer/src/lib/overview.ts',
  'src/renderer/src/lib/pane-grid.ts',
  'src/renderer/src/lib/tab-pins.ts',
  'src/shared/settings-layers.ts',
  'src/shared/recent-vaults.ts',
  'src/shared/word-diff.ts',
  'src/shared/code-format.ts',
  'src/shared/variables.ts',
  'src/shared/text-files.ts',
  'src/shared/remote-run.ts',
  'src/shared/wire-frames.ts',
  'src/shared/lsp-docs.ts',
  'src/shared/debug-lines.ts',
  'src/shared/chords.ts',
  'src/shared/pairs.ts',
  'src/shared/problems.ts',
  'src/shared/link-index.ts',
  'src/shared/display-protocol.ts',
  'src/shared/line-changes.ts',
  'src/shared/lsp-edits.ts',
  'src/shared/lsp-replies.ts',
  'src/shared/find-in-note.ts',
  'src/shared/terminal-tabs.ts',
  'src/shared/git.ts',
  'src/renderer/src/lib/code-guides.ts',
  'src/shared/replace-one.ts',
  'src/renderer/src/lib/recent-list.ts',
  'src/renderer/src/lib/quick-query.ts',
  'src/renderer/src/lib/nav-history.ts'
]

export default defineConfig({
  resolve: {
    alias: {
      '@shared': resolve(__dirname, 'src/shared'),
      '@': resolve(__dirname, 'src/renderer/src')
    }
  },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: FULLY_COVERED,
      reporter: ['text'],
      thresholds: { lines: 100, branches: 100, functions: 100, statements: 100, perFile: true }
    }
  }
})
