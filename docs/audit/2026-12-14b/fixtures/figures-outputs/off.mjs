// usage: node off.mjs "needle" -> the caret offset of the needle in the focused note
import { execFileSync } from 'node:child_process'
const needle = process.argv[2]
const js = `(()=>{const c=document.activeElement?.closest?.('.cm-editor')?.querySelector('.cm-content')||document.querySelector('.cm-content');const v=(c.cmView||c.cmTile).view;return v.state.doc.toString().indexOf(${JSON.stringify(needle)})})()`
const out = execFileSync('node', ['scripts/stone-ctl.mjs', 'eval', js], { encoding: 'utf8' })
console.log(JSON.parse(out).value)
