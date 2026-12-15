(() => { const e = document.activeElement; const cs = getComputedStyle(e); const name = (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 30);
const ring = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0 || (cs.boxShadow && cs.boxShadow !== 'none');
return (ring ? 'RING ' : 'NONE ') + e.tagName + '.' + String(e.className).slice(0, 30) + ' ' + JSON.stringify(name) })()
