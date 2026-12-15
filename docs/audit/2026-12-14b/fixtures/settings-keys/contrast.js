(() => {
const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 } };
const lum = ({r,g,b}) => { const f = (v) => { v/=255; return v <= 0.03928 ? v/12.92 : Math.pow((v+0.055)/1.055, 2.4) }; return 0.2126*f(r)+0.7152*f(g)+0.0722*f(b) };
const blend = (fg, bg) => ({ r: fg.r*fg.a + bg.r*(1-fg.a), g: fg.g*fg.a + bg.g*(1-fg.a), b: fg.b*fg.a + bg.b*(1-fg.a), a: 1 });
const bgOf = (el) => { const stack = []; let e = el; while (e) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0) { stack.push(c); if (c.a >= 1) break } e = e.parentElement } let bg = { r: 255, g: 255, b: 255, a: 1 }; if (!stack.length || stack[stack.length-1].a < 1) { const h = parse(getComputedStyle(document.documentElement).backgroundColor); if (h && h.a) bg = h } for (let i = stack.length - 1; i >= 0; i--) bg = blend(stack[i], bg); return bg };
const ratio = (a, b) => { const l1 = lum(a), l2 = lum(b); return ((Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05)) };
const out = {};
const sels = window.__sels || [];
for (const [name, sel, prop] of sels) {
  const el = document.querySelector(sel); if (!el) { out[name] = 'missing'; continue }
  const cs = getComputedStyle(el, prop === 'placeholder' ? '::placeholder' : null);
  let fg = parse(prop === 'outline' ? cs.outlineColor : cs.color); const bg = bgOf(prop === 'outline' && el.parentElement ? el.parentElement : el);
  fg = blend(fg, bg);
  out[name] = ratio(fg, bg).toFixed(2) + ' (' + (prop === 'outline' ? cs.outlineColor : cs.color) + ' on ' + `rgb(${Math.round(bg.r)},${Math.round(bg.g)},${Math.round(bg.b)})` + ')';
}
return out })()
