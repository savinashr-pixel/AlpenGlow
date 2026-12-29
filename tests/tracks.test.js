import test from 'node:test';
import assert from 'node:assert/strict';
import { TRACKS } from '../shared/tracks.js';
import { buildTrack } from '../shared/track.js';

// Layouts from version 1. Lap times are saved against these, so they must not move.
const V1_LENGTH = { 'alpine-pass': 3186.27, 'glacier-run': 3095.39, 'smaragd-lakes': 2470.74, 'fjord-line': 2581.41, 'aurora-night': 2419.43, 'ember-caldera': 2839.74, 'red-canyon': 2693.59, 'cliff-coast': 2466.26, 'blossom-hills': 2891.75, 'neon-harbor': 3164.20, 'monsoon-jungle': 2589.56, 'salt-mirror': 2848.18 };

const HEX = /^#[0-9a-f]{6}$/i;
const lengthOf = (p) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z); }, 0);

test('there are 24 distinct tracks and the required settings', () => {
  assert.equal(TRACKS.length, 24);
  assert.equal(new Set(TRACKS.map((t) => t.id)).size, TRACKS.length);
  assert.equal(new Set(TRACKS.map((t) => t.theme)).size, TRACKS.length);
  for (const th of ['alps', 'glacier', 'fjord', 'aurora']) assert.ok(TRACKS.some((t) => t.theme === th), th);
  const a = TRACKS.find((t) => t.theme === 'aurora');
  assert.equal(a.timeOfDay, 'night'); assert.equal(a.weather, 'snow');
});

for (const t of TRACKS) {
  const p = t.points, n = p.length;
  test(`${t.id}: fields`, () => {
    for (const k of ['id', 'name', 'region', 'blurb', 'theme']) assert.ok(t[k], k);
    assert.ok(t.difficulty >= 1 && t.difficulty <= 5 && t.laps >= 1 && t.width >= 14 && t.width <= 18);
    assert.ok(['clear', 'snow', 'rain', 'fog', 'storm'].includes(t.weather));
    assert.ok(['dawn', 'day', 'sunset', 'night'].includes(t.timeOfDay));
    assert.equal(t.palette.sky.length, 3);
    for (const h of [...t.palette.sky, ...['fog', 'ground', 'groundAlt', 'road', 'roadAlt', 'edge', 'sun', 'accent'].map((k) => t.palette[k])]) assert.match(h, HEX);
    for (const c of t.pickups) assert.ok(c.t >= 0 && c.t < 1 && Math.abs(c.lane) <= 1 && ['coin', 'fuel'].includes(c.type));
    for (const f of t.features) assert.ok(f.from >= 0 && f.from < f.to && f.to <= 1);
  });
  test(`${t.id}: length 1.8-4 km`, () => { const L = lengthOf(p); assert.ok(L >= 1800 && L <= 4000, `${L}`); });
  test(`${t.id}: grade under 14%`, () => {
    p.forEach((a, i) => { const b = p[(i + 1) % n], g = Math.abs(b.y - a.y) / Math.hypot(b.x - a.x, b.z - a.z); assert.ok(g < 0.14, `${g} at ${i}`); });
  });
  test(`${t.id}: corner radius at least 32 m`, () => {
    p.forEach((b, i) => {
      const a = p[(i + n - 1) % n], c = p[(i + 1) % n];
      const A = Math.hypot(b.x - a.x, b.z - a.z), B = Math.hypot(c.x - b.x, c.z - b.z), C = Math.hypot(c.x - a.x, c.z - a.z);
      const area2 = Math.abs((b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z));
      const R = area2 < 1e-6 ? 1e9 : (A * B * C) / (2 * area2);
      assert.ok(R >= 32, `radius ${R.toFixed(1)} at ${i}`);
    });
  });
  test(`${t.id}: keeps 40 m from itself`, () => {
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const gap = Math.min(j - i, n - (j - i)) * 20;
      if (gap < 140) continue;
      const d = Math.hypot(p[i].x - p[j].x, p[i].z - p[j].z);
      assert.ok(d >= 40 || Math.abs(p[i].y - p[j].y) >= 10, `${d.toFixed(1)} m between ${i} and ${j}`);
    }
  });
  const L = lengthOf(p), T = buildTrack(t), hw = t.width / 2, roofed = (a, b) => t.features.some((f) => ['tunnel', 'cave'].includes(f.type) && b > f.from && a < f.to);
  test(`${t.id}: pads of clearly different lengths, clear of ramps`, () => {
    assert.ok(t.pads.length >= 8 && t.pads.length <= 14, `${t.pads.length}`);
    const l = t.pads.map((q) => q.length); assert.ok(Math.min(...l) <= 14 && Math.max(...l) >= 50 && new Set(l).size >= 4, l.join());
    for (const q of t.pads) { assert.ok(q.t > 0 && q.t + q.length / L < 1 && Math.abs(q.lane) <= 1); assert.ok(Math.abs(q.lane) * (hw - 1.6) + q.width / 2 <= hw + 0.05); }
    t.pads.forEach((a, i) => t.pads.forEach((b, j) => { if (j > i) assert.ok(b.t > a.t + a.length / L, 'pads overlap'); }));
    for (const r of t.ramps) for (const q of t.pads) assert.ok(q.t + q.length / L < r.t || q.t > r.t + (r.length + 80) / L, 'pad under a flight');
  });
  test(`${t.id}: ramps have room to land`, () => {
    assert.ok(t.ramps.length >= 2 && t.ramps.some((r) => r.twist));
    for (const r of t.ramps) {
      assert.ok([-1, 0, 1].includes(r.twist) && r.width < t.width * 0.6 && Math.abs(r.lane) * (hw - 1.6) + r.width / 2 < hw);
      assert.ok(!roofed(r.t, r.t + 140 / L), 'roof over a flight');
      for (let s = 0; s <= 140; s += 5) assert.ok(Math.abs(T.curvatureAt(r.t * T.length + s)) < 0.013, `bend ${T.curvatureAt(r.t * T.length + s)} at ${r.t}`);
    }
  });
  test(`${t.id}: shortcuts are shorter, driveable and out of the way`, () => {
    assert.ok(t.shortcuts.length >= 1 && t.shortcuts.length <= 2);
    for (const c of t.shortcuts) {
      const q = c.points, main = (c.to - c.from) * L; assert.ok(c.hint && c.surface && c.saves > main * 0.08 && c.saves < main * 0.25, `${c.saves} of ${main}`);
      assert.ok(!t.features.some((f) => c.to > f.from && c.from < f.to), 'feature inside');
      q.forEach((a, i) => {
        const u = i / (q.length - 1), pr = T.project(a, (c.from + (c.to - c.from) * u) * T.length); assert.equal(Math.sign(pr.d), c.side, 'wrong side');
        if (u > 0.38 && u < 0.62) assert.ok(Math.abs(pr.d) > hw + 9, `too close: ${pr.d}`);
        if (i) { const b = q[i - 1]; assert.ok(Math.abs(a.y - b.y) / Math.hypot(a.x - b.x, a.z - b.z) < 0.17, 'steep'); }
        for (const s of T.samples) if (s.s < c.from * T.length - 60 || s.s > c.to * T.length + 60) assert.ok(Math.hypot(s.pos.x - a.x, s.pos.z - a.z) > hw + 10, 'touches another part of the lap');
      });
    }
  });
  if (V1_LENGTH[t.id]) test(`${t.id}: same layout as version 1`, () => assert.ok(Math.abs(L - V1_LENGTH[t.id]) < 0.05, `${L}`));
}
