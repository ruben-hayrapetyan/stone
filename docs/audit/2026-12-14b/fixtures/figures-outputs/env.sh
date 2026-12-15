cd /Users/rubenhayrapetyan/Downloads/Code/stone
A="$(dirname "$0")"
export STONE_CTL_DIR=$A/session
C(){ node scripts/stone-ctl.mjs "$@"; }
bar(){ node docs/audit/2026-12-11/fixtures/bar.mjs "$@"; }
xy(){ node docs/audit/2026-12-11/fixtures/coords.mjs "$@"; }
wait_ms(){ node -e "setTimeout(()=>{},$1)"; }
off(){ node $A/off.mjs "$@"; }
runb(){ C select $(off "$1") >/dev/null; C press Mod+Shift+Enter >/dev/null; }
goto(){ node $A/goto.mjs "$@"; }
