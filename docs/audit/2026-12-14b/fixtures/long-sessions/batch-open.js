(async()=>{const I=(n,...a)=>window.__stoneControl.invoke(n,a); const settle=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
const path=(n)=>{const a=Math.floor(n/250), b=Math.floor((n%250)/25); return 'Area '+String(a).padStart(2,'0')+'/Topic '+b+'/Note '+String(n).padStart(4,'0')+'.md'};
const ts=[]; for (let n=START;n<START+COUNT;n++){const t0=performance.now(); const p=I('call','openNote',[path(n),{newTab:true}]); await settle(); ts.push(performance.now()-t0); await p; await I('run','close-tab','');}
const st=await I('state',['docs']); const docs=Object.keys(st.value.docs||{}).length; ts.sort((a,b)=>a-b);
return {opened: COUNT, median: Math.round(ts[ts.length>>1]), max: Math.round(ts[ts.length-1]), heapMB: Math.round(performance.memory.usedJSHeapSize/1e6), docs, nodes: document.querySelectorAll('*').length, closedTabs: (await I('state',['closedTabs'])).value.closedTabs.length}})()
