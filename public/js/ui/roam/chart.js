// The Valmora chart: height bands and contour lines drawn once from heightAt/surfaceAt, roads as vector paths.
// Used by the small map strip in the HUD and by the full-screen map.
import { clamp } from '../dom.js';

const N = 400, PX = 1600;
const BANDS = [[0, [38, 48, 104]], [0.12, [46, 58, 120]], [0.3, [62, 66, 138]], [0.5, [88, 80, 160]], [0.7, [130, 112, 190]], [0.86, [186, 176, 226]], [1, [232, 236, 255]]];
const TINT = { sand: [150, 104, 110], snow: [196, 206, 244], ice: [140, 198, 240], dirt: [92, 74, 128], rock: [92, 86, 150] };
const WATER = [24, 96, 150];

export function buildChart(map) {
  const R = map.ROAM, w = R.size?.x ?? R.size, d = R.size?.z ?? R.size, x0 = R.min?.x ?? -w / 2, z0 = R.min?.z ?? -d / 2;
  const hs = new Float32Array(N * N), wet = new Uint8Array(N * N), tint = new Array(N * N);
  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = x0 + (i / (N - 1)) * w, z = z0 + (j / (N - 1)) * d, y = map.heightAt(x, z), k = j * N + i, s = map.surfaceAt(x, z);
    hs[k] = y; wet[k] = s === 'water' ? 1 : 0; tint[k] = TINT[s] || null;
    if (!wet[k]) { lo = Math.min(lo, y); hi = Math.max(hi, y); }
  }
  const cv = document.createElement('canvas'); cv.width = PX; cv.height = Math.round(PX * d / w);
  const small = document.createElement('canvas'); small.width = small.height = N;
  const sc = small.getContext('2d'), img = sc.createImageData(N, N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, t = clamp((hs[k] - lo) / (hi - lo || 1), 0, 1);
    let b = 1; while (b < BANDS.length - 1 && t > BANDS[b][0]) b++;
    const [a0, ca] = BANDS[b - 1], [a1, cb] = BANDS[b], f = (t - a0) / (a1 - a0);
    // light from the north-west, like the sun on the peaks
    const e = hs[j * N + Math.min(N - 1, i + 1)] - hs[j * N + Math.max(0, i - 1)], s = hs[Math.min(N - 1, j + 1) * N + i] - hs[Math.max(0, j - 1) * N + i];
    const shade = clamp(1 + (e + s) * -0.008, 0.68, 1.28), tn = tint[k];
    for (let c = 0; c < 3; c++) {
      let v = ca[c] + (cb[c] - ca[c]) * f; if (tn) v = v * 0.55 + tn[c] * 0.45;
      img.data[k * 4 + c] = wet[k] ? WATER[c] : v * shade;
    }
    img.data[k * 4 + 3] = 255;
  }
  sc.putImageData(img, 0, 0);
  const cx = cv.getContext('2d'); cx.imageSmoothingQuality = 'high'; cx.drawImage(small, 0, 0, cv.width, cv.height);
  // contour lines by marching squares
  const sx = cv.width / (N - 1), sz = cv.height / (N - 1), step = Math.max(12, (hi - lo) / 16);
  for (let n = 1, lv = lo + step; lv < hi; lv += step, n++) {
    cx.beginPath();
    for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) {
      const k = j * N + i; if (wet[k]) continue;
      const a = hs[k], b = hs[k + 1], c = hs[k + N + 1], e = hs[k + N], p = [];
      if ((a < lv) !== (b < lv)) p.push([i + (lv - a) / (b - a), j]);
      if ((b < lv) !== (c < lv)) p.push([i + 1, j + (lv - b) / (c - b)]);
      if ((e < lv) !== (c < lv)) p.push([i + (lv - e) / (c - e), j + 1]);
      if ((a < lv) !== (e < lv)) p.push([i, j + (lv - a) / (e - a)]);
      for (let q = 0; q + 1 < p.length; q += 2) { cx.moveTo(p[q][0] * sx, p[q][1] * sz); cx.lineTo(p[q + 1][0] * sx, p[q + 1][1] * sz); }
    }
    cx.strokeStyle = n % 4 ? '#ffffff1c' : '#ffffff40'; cx.lineWidth = n % 4 ? 1 : 1.6; cx.stroke();
  }
  const paths = { highway: new Path2D(), street: new Path2D(), mountain: new Path2D(), dirt: new Path2D() };
  for (const r of R.roads) { const p = paths[r.kind] || paths.street; r.points.forEach((q, i) => (i ? p.lineTo(q.x, q.z) : p.moveTo(q.x, q.z))); }
  return { canvas: cv, x0, z0, w, d, paths, R };
}

const ROAD = [['dirt', 5, '#c9a27e'], ['street', 7, '#dfe5ff'], ['mountain', 8, '#f3f7ff'], ['highway', 13, '#ffc857']];
// The context must already be transformed to world metres; `px` is metres per screen pixel.
export function drawChart(cx, ch, px, { minWidth = 1.4 } = {}) {
  cx.drawImage(ch.canvas, ch.x0, ch.z0, ch.w, ch.d);
  cx.lineJoin = cx.lineCap = 'round';
  for (const [k, w] of ROAD) { cx.strokeStyle = '#140d38'; cx.lineWidth = Math.max(w, minWidth * px) + 2.6 * px; cx.stroke(ch.paths[k]); }
  for (const [k, w, c] of ROAD) { cx.strokeStyle = c; cx.lineWidth = Math.max(w, minWidth * px); if (k === 'dirt') cx.setLineDash([9 * px, 5 * px]); cx.stroke(ch.paths[k]); cx.setLineDash([]); }
}
export function drawRoute(cx, pts, px, color = '#ff3d7f') {
  if (!pts?.length) return;
  cx.beginPath(); pts.forEach((p, i) => (i ? cx.lineTo(p.x, p.z) : cx.moveTo(p.x, p.z)));
  cx.strokeStyle = '#fff'; cx.lineWidth = 7 * px; cx.stroke(); cx.strokeStyle = color; cx.lineWidth = 4.4 * px; cx.stroke();
}

// One glyph per kind of place: our own simple shapes on a leaning tab.
export const PIN = {
  speedtrap: { c: '#6fd3ff', n: 'Speed gate', d: 'M-5 4 0-5 5 4M0-1V5' }, driftzone: { c: '#ff9ac1', n: 'Drift zone', d: 'M-5 4C-5-3 1-4 1 0S5 3 5-4' },
  jump: { c: '#ffc857', n: 'Jump', d: 'M-6 4H-1L5-4M1-4H5V0' }, race: { c: '#ff6a3d', n: 'Street race', d: 'M-4 5V-5H5L2-2 5 1H-4' },
  collectible: { c: '#8fe388', n: 'Collectible', d: 'M0-5 5 0 0 5-5 0z' }, landmark: { c: '#f3f7ff', n: 'Landmark', d: 'M-6 5-1-5 2 0 3-2 6 5z' },
  garage: { c: '#b7c4f2', n: 'Garage', d: 'M-5 5V-1L0-5 5-1V5M-2 5V1H2V5' }, viewpoint: { c: '#d9c9ff', n: 'Viewpoint', d: 'M-6 0C-3-5 3-5 6 0 3 5-3 5-6 0zM0-1.4V1.4' },
  taxi: { c: '#ffc857', n: 'Marmot Cabs', d: 'M0-5V0M-4 5C-4 1 4 1 4 5' }, taxi_waiting: { c: '#ffc857', n: 'Passenger', d: 'M0-5V0M-4 5C-4 1 4 1 4 5' }, taxi_drop: { c: '#ff3d7f', n: 'Destination', d: 'M0 5V-5L5-2 0 1' },
  football: { c: '#8fe388', n: 'Stadium', d: 'M0-5 4.7-1.5 3 4-3 4-4.7-1.5zM0-1.6V1.6' }, pad: { c: '#ff6a3d', n: 'Nitro pad', d: 'M-4 4 0-4 4 4M-2 5 0 1 2 5' },
  police: { c: '#8fa8ff', n: 'Warden station', d: 'M0-6 5-4V0C5 3 2 5 0 6-2 5-5 3-5 0V-4z' }, hideout: { c: '#ff9ac1', n: 'Hide-out', d: 'M-6 1C-3-4 2-5 6-1 3 0 2 4-3 4z' },
  pursuit: { c: '#8fa8ff', n: 'Cops and Robbers', d: 'M0-6 5-4V0C5 3 2 5 0 6-2 5-5 3-5 0V-4z' }, suspect: { c: '#ff9ac1', n: 'Magpie', d: 'M-6 1C-3-4 2-5 6-1 3 0 2 4-3 4z' }, warden: { c: '#8fa8ff', n: 'Warden', d: 'M0-6 5-4V0C5 3 2 5 0 6-2 5-5 3-5 0V-4z' },
  waypoint: { c: '#ff3d7f', n: 'Waypoint', d: 'M-4-4 4 4M4-4-4 4' }, checkpoint: { c: '#ff6a3d', n: 'Gate', d: 'M-4 5V-4M4 5V-4M-4-2H4' }, finish: { c: '#ff3d7f', n: 'Finish', d: 'M-4 5V-5H5L2-2 5 1H-4' },
};
const glyphs = new Map();
export function pin(cx, type, x, y, size = 11, { dim = false, sel = false, done = false, color } = {}) {
  const p = PIN[type] || PIN.landmark, c = color || p.c;
  if (!glyphs.has(type)) glyphs.set(type, new Path2D(p.d));
  cx.save(); cx.translate(x, y); cx.globalAlpha = dim ? 0.55 : 1; const k = size / 9; cx.scale(k, k);
  cx.beginPath(); cx.moveTo(-6, -9); cx.lineTo(10, -9); cx.lineTo(6, 9); cx.lineTo(-10, 9); cx.closePath();
  cx.fillStyle = sel ? '#fff' : done ? c : '#140d38'; cx.fill(); cx.lineWidth = sel ? 2.4 : 1.5; cx.strokeStyle = sel ? '#ff6a3d' : c; cx.stroke();
  cx.strokeStyle = sel || done ? '#140d38' : c; cx.lineWidth = 1.9; cx.lineJoin = cx.lineCap = 'round'; cx.stroke(glyphs.get(type));
  cx.restore();
}
export function arrow(cx, x, y, heading, size, color = '#ff6a3d') {
  cx.save(); cx.translate(x, y); cx.rotate(Math.PI - heading); cx.beginPath(); cx.moveTo(0, -size); cx.lineTo(size * 0.72, size * 0.8); cx.lineTo(0, size * 0.36); cx.lineTo(-size * 0.72, size * 0.8); cx.closePath();
  cx.fillStyle = color; cx.fill(); cx.lineWidth = size * 0.2; cx.strokeStyle = '#fff'; cx.stroke(); cx.restore();
}
