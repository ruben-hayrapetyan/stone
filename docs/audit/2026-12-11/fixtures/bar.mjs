// From the repo root with STONE_CTL_DIR set. usage: node bar.mjs "code text" [maxChars] [noscroll] -> the run bar text under the block that holds the text
import { execFileSync } from 'node:child_process'
const needle = process.argv[2]
const max = Number(process.argv[3] ?? 400)
const scroll = process.argv[4] !== 'noscroll'
const js = `(()=>{const c=document.querySelector('.cm-content');const v=(c.cmView||c.cmTile).view;const t=v.state.doc.toString();const i=t.indexOf(${JSON.stringify(needle)});if(i<0)return 'not found';const close=t.indexOf('\\n'+String.fromCharCode(96).repeat(3),i);const line=v.state.doc.lineAt(close+1);if(${scroll})v.dispatch({effects:v.constructor.scrollIntoView(line.from,{y:'center'})});return new Promise(r=>setTimeout(()=>{const els=[...document.querySelectorAll('.cm-run')];let best=null;for(const e of els){let b;try{b=v.posAtDOM(e)}catch{continue}if(b>=line.from&&b<=line.to+1){best=e;break}}r(best?best.innerText.replace(/\\n/g,' | ').slice(0,${max}):'no bar')},250))})()`
const out = execFileSync('node', ['scripts/stone-ctl.mjs', 'eval', js], { encoding: 'utf8' })
try { console.log(JSON.parse(out).value) } catch { console.log(out) }
