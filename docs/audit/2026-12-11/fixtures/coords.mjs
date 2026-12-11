// From the repo root with STONE_CTL_DIR set. usage: node coords.mjs "needle" [offsetInNeedle] -> x,y of that character in the focused note
import { execFileSync } from 'node:child_process'
const needle = process.argv[2]
const off = Number(process.argv[3] ?? 1)
const js = `(()=>{const c=document.querySelector('.cm-content');const v=(c.cmView||c.cmTile).view;const t=v.state.doc.toString();const i=t.indexOf(${JSON.stringify(needle)});if(i<0)return 'nf';const p=i+${off};v.dispatch({effects:v.constructor.scrollIntoView(p,{y:'center'})});return new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>{const q=v.coordsAtPos(p);r(Math.round(q.left+2)+','+Math.round((q.top+q.bottom)/2))})))})()`
const out = execFileSync('node', ['scripts/stone-ctl.mjs', 'eval', js], { encoding: 'utf8' })
console.log(JSON.parse(out).value)
