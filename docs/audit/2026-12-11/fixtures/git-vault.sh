#!/bin/bash
# Builds the fixture Git vault used by every repro in git.md: setup.sh <dir>
set -e
V=$1; rm -rf "$V"; mkdir -p "$V"; cd "$V"
G="git -c user.name=audit -c user.email=audit@example.invalid"
printf '# Welcome\n\nThis is the first paragraph of the welcome note.\n\n## Section one\n\n- alpha\n- beta\n- gamma\n\n## Section two\n\nSome closing words here.\nLast line of the note.\n' > Welcome.md
printf -- '---\ntags: [ideas, draft]\nstatus: open\n---\n# Ideas\n\nOne idea per line.\nSecond idea.\nThird idea.\n' > Ideas.md
mkdir -p Projects; printf '# Plan\n\nStep one.\nStep two.\nStep three.\n' > Projects/Plan.md
printf '# Windows note\r\n\r\nLine one with CRLF.\r\nLine two with CRLF.\r\n' > Crlf.md
printf '# Blocks\n\nIntro line.\n\n```python\nx = 1\ny = 2\nprint(x + y)\n```\n\n| Name | Value |\n| ---- | ----- |\n| a    | 1     |\n| b    | 2     |\n\n> A quote line.\n\n$$\nE = mc^2\n$$\n\nOutro line.\n' > Blocks.md
printf '# Only main\n\nThis note exists only on main.\n' > OnlyMain.md
python3 -c "
lines=['# Long note','']+[f'Line {i} of the long note, with some words to make it realistic.' for i in range(1,5001)]
open('Long.md','w').write('\n'.join(lines)+'\n')"
git init -q -b main .
git add -A; $G commit -q -m "First commit"
git checkout -q -b feature
git rm -q OnlyMain.md
printf '# Plan (feature branch)\n\nStep one on feature.\nStep two.\nStep three.\nStep four on feature.\n' > Projects/Plan.md
$G commit -q -am "Feature branch"
git checkout -q main
echo "Untracked note body." > Untracked.md
