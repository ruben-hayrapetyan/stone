#!/bin/bash
# Stone's heavy suites on the remote Linux box, through remote-run: it works on a throwaway
# copy of the project and deletes it afterwards, so nothing is left there.
#
#   scripts/remote.sh check              npm run check
#   scripts/remote.sh ui [vitest args]   the UI scenarios under a virtual display (Xvfb)
#
# The box needs Node, Xvfb and Electron's libraries (PROGRESS.md decision 120).
set -euo pipefail
cd "$(dirname "$0")/.."

# Install scripts are skipped because they patch the Mac's dev Electron; node-pty is then built by hand.
install='npm ci --ignore-scripts --no-audit --no-fund --loglevel=error && npm rebuild node-pty --loglevel=error && node scripts/fix-node-pty.mjs'

# The tests' temporary folders go inside the copy, so they are deleted with it. In the box's /tmp they
# were left behind, 2.2 GB of throwaway vaults by 2026-12-08, until /tmp filled up during a run. Not
# `.tmp`: Stone skips a folder whose name ends in .tmp, and every vault under one went unwatched.
own_tmp='export TMPDIR="$PWD/test-temp" && mkdir -p "$TMPDIR"'

case "${1:-}" in
  check)
    remote-run -- bash -lc "set -e; $own_tmp; export ELECTRON_SKIP_BINARY_DOWNLOAD=1; $install; npm run check"
    ;;
  ui)
    shift
    # Electron's download is kept inside the copy rather than in the box's home folder. Its sandbox
    # helper would have to be owned by root, which a throwaway copy can't be, so the sandbox is off.
    remote-run -o test-results -- bash -lc "set -e
      $own_tmp
      export electron_config_cache=\"\$PWD/.electron-cache\"
      $install
      node node_modules/electron/install.js
      export ELECTRON_DISABLE_SANDBOX=1
      mkdir -p test-results
      xvfb-run -a -s '-screen 0 1920x1080x24' npx vitest run --config vitest.ui.config.ts $*"
    ;;
  *)
    echo "usage: scripts/remote.sh check | ui [vitest args]" >&2
    exit 2
    ;;
esac
