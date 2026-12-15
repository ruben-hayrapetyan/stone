#!/bin/sh
C="$(dirname "$0")/c"
$C eval 'window.__sels = [["editor text", ".cm-line"], ["tree folder name", ".treerow__label"], ["tree note name", "[role=treeitem]:not([aria-expanded]) .treerow__label"], ["tree count", ".treerow__count"], ["sidebar footer", ".sidebar__foot--stats span"], ["titlebar search", ".omni"], ["omni hint", ".omni__hint"], ["note Saved", ".note__saved"], ["panel eyebrow", ".eyebrow"], ["status bar item", ".status-bar__item"], ["New note btn", ".sidebar__new"], ["search placeholder", ".sidebar input", "placeholder"], ["breadcrumb", ".note__crumbs b, .crumbs b, b"]]; 1' >/dev/null
$C eval "$(cat "$(dirname "$0")/contrast.js")" | grep -v '^[{}]'
$C eval '(() => { const s = getComputedStyle(document.documentElement); return [document.documentElement.dataset.theme, "focus-ring " + s.getPropertyValue("--focus-ring"), "bg " + s.getPropertyValue("--bg"), "sidebar " + getComputedStyle(document.querySelector(".sidebar")).backgroundColor, "page " + getComputedStyle(document.querySelector(".cm-editor")).backgroundColor, "body " + getComputedStyle(document.body).backgroundColor] })()' | tr -d '\n'
echo
