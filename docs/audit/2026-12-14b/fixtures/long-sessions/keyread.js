(()=>{const e=[...window.__evt].sort((a,b)=>a-b); return {keydownsOver16ms: e.length, median: e[e.length>>1]||0, max: e[e.length-1]||0}})()
