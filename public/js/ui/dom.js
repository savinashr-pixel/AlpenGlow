// Small DOM kit shared by every screen. Text always goes in as text nodes, never as HTML.
export function h(tag, props = {}, ...kids) {
  const [t, ...cls] = tag.split('.');
  const el = document.createElement(t || 'div');
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className += ' ' + v;
    else if (k === 'style') { for (const [p, x] of Object.entries(v)) if (x != null) p.startsWith('--') ? el.style.setProperty(p, x) : (el.style[p] = x); }
    else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  add(el, kids);
  return el;
}
function add(el, kids) { for (const k of kids.flat(Infinity)) if (k != null && k !== false) el.append(k.nodeType ? k : String(k)); }
export const fill = (el, ...kids) => { el.replaceChildren(); add(el, kids); return el; };
const NS = 'http://www.w3.org/2000/svg';
export function svg(tag, props = {}, ...kids) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(props)) if (v != null) el.setAttribute(k, v);
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) el.append(k);
  return el;
}

// `choice`: focusing this control chooses something, so the mouse must click it; hovering only highlights.
// A button: real <button>, data-action, optional data-id. `locked` keeps it focusable and explains itself.
export function btn(label, action, onClick, { id, cls = '', locked, sub, icon, focus, choice, ...rest } = {}) {
  return h('button', { type: 'button', class: `btn ${cls} ${locked ? 'locked' : ''}`, 'data-action': action, 'data-id': id, 'data-autofocus': focus, 'data-choice': choice, 'aria-disabled': locked ? 'true' : null, onclick: onClick, ...rest },
    icon, h('span.lbl', {}, label), sub != null && h('span.sub', {}, sub));
}

export const fmtTime = (t) => {
  if (t == null || !isFinite(t) || t <= 0) return '–:––.–––';
  const ms = Math.round(t * 1000);
  return `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}.${String(ms % 1000).padStart(3, '0')}`;
};
export const ord = (n) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
export const money = (n) => Math.round(n || 0).toLocaleString('en-US');
export const speed = (ms, units) => Math.round(units === 'mph' ? ms * 2.23694 : ms * 3.6);
export const unitLabel = (u) => (u === 'mph' ? 'mph' : 'km/h');

// Smooth closed path through the control points, seen from above.
export function mapGeometry(def, size = 100, pad = 8) {
  const p = def.points;
  const xs = p.map((q) => q.x), zs = p.map((q) => q.z);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  const k = (size - pad * 2) / Math.max(x1 - x0, z1 - z0, 1);
  const ox = (size - (x1 - x0) * k) / 2, oz = (size - (z1 - z0) * k) / 2;
  const map = (x, z) => [ox + (x - x0) * k, oz + (z - z0) * k];
  const pts = p.map((q) => map(q.x, q.z));
  const n = pts.length;
  let d = `M${pts[0].map((v) => v.toFixed(1))}`;
  for (let i = 0; i < n; i++) {
    const a = pts[(i + n - 1) % n], b = pts[i], c = pts[(i + 1) % n], e = pts[(i + 2) % n];
    d += `C${(b[0] + (c[0] - a[0]) / 6).toFixed(1)} ${(b[1] + (c[1] - a[1]) / 6).toFixed(1)} ${(c[0] - (e[0] - b[0]) / 6).toFixed(1)} ${(c[1] - (e[1] - b[1]) / 6).toFixed(1)} ${c[0].toFixed(1)} ${c[1].toFixed(1)}`;
  }
  return { d: d + 'Z', map, pts };
}
export function minimap(def, cls = '') {
  const g = mapGeometry(def);
  const [a, b] = g.pts;
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l * 5, ny = (b[0] - a[0]) / l * 5;
  return svg('svg', { viewBox: '0 0 100 100', class: `minimap ${cls}`, 'aria-hidden': 'true' },
    svg('path', { d: g.d, class: 'mm-under' }), svg('path', { d: g.d, class: 'mm-line' }),
    svg('path', { d: `M${a[0] - nx} ${a[1] - ny}L${a[0] + nx} ${a[1] + ny}`, class: 'mm-start' }));
}
export const stars = (n, of = 3) => h('span.stars', { 'aria-label': `${n} of ${of} stars` }, Array.from({ length: of }, (_, i) => h('i', { class: i < n ? 'on' : '' })));
export const meter = (label, v, extra, text) => h('div.meter', {}, h('span', {}, label),
  h('div.bar', {}, extra != null && h('i.ghost', { style: { width: `${Math.min(100, extra * 100)}%` } }), h('i', { style: { width: `${Math.max(2, Math.min(100, v * 100))}%` } })), text != null && h('b', {}, text));
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
