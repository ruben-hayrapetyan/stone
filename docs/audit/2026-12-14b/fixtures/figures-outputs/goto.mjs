// usage: node goto.mjs "needle" [start|center] -> scrolls the focused note so the needle is in view
import { execFileSync } from 'node:child_process'
const needle = process.argv[2]
const y = process.argv[3] ?? 'start'
const js = `(()=>{const c=document.activeElement?.closest?.('.cm-editor')?.querySelector('.cm-content')||document.querySelector('.cm-content');const v=(c.cmView||c.cmTile).view;const i=v.state.doc.toString().indexOf(${JSON.stringify(needle)});if(i<0)return 'nf';v.dispatch({effects:v.constructor.scrollIntoView(i,{y:'${y}'})});return new Promise(r=>setTimeout(()=>r(i),400))})()`
const out = execFileSync('node', ['scripts/stone-ctl.mjs', 'eval', js], { encoding: 'utf8' })
console.log(JSON.parse(out).value)
