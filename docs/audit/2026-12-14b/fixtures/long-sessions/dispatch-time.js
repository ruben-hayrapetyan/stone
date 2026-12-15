(async()=>{const v=document.querySelector('.cm-content').cmTile.view; if(!v) return 'no view';
const settle=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))); const pos=v.state.selection.main.head; const d=[], t=[];
for(let i=0;i<8;i++){const t0=performance.now(); v.dispatch({changes:{from:pos+i, insert:'x'}, selection:{anchor:pos+i+1}, userEvent:'input.type'}); const t1=performance.now(); await settle(); d.push(Math.round(t1-t0)); t.push(Math.round(performance.now()-t0));}
return {lines: v.state.doc.lines, dispatchMs: d, toPaintMs: t}})()
