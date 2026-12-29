// Screens for Valmora. The session (ui/roam/session.js) stays mounted behind all of them.
import { h, btn, fill, stars, money, ord, fmtTime, clamp } from '../dom.js';
import { stepper, slider } from '../ui.js';
import { hints, NAV, isSpecial, unlockText } from './common.js';
import { drawChart, drawRoute, pin, arrow, PIN } from '../roam/chart.js';
import { dist } from '../roam/hud.js';
import { STATIONS } from '../roam/radio.js';
import { K } from './race.js';
import { siteBests } from '/shared/progression.js';
import { DIFFICULTIES, CARS } from '/shared/catalog.js';

const gone = (g) => ({ el: h('section', {}, h('div.pausebox', {}, h('h1', {}, 'Valmora is closed'), btn('Main menu', 'menu', () => g.ui.show('menu'), { cls: 'mm' }))), back: () => g.ui.show('menu') });

export function roam(g) { return g.session ? { el: g.session.hud.root } : gone(g); }

export function roampause(g) {
  const s = g.session; if (!s) return gone(g);
  const A = s.act.state, busy = A.taxi ? 'End the shift' : A.football ? 'Leave the match' : A.pursuit ? 'Leave the chase' : A.active ? 'Stop this event' : null, go = () => s.resume();
  const b = (l, id, f, o) => btn(l, id, f, { cls: 'mm', ...o });
  return {
    el: h('section', {}, h('div.pausebox', {}, h('p.region', {}, s.regionName || 'Valmora'), h('h1', {}, 'Paused'), b('Resume', 'resume', go, { focus: true }), b('Map', 'map', () => g.ui.show('roammap')),
      busy ? b(busy, 'stop', () => { s.stopActivity(); s.resume(); }) : [b('Taxi shift', 'taxi', () => { s.resume(); s.startTaxi(); }), b('Cops and Robbers', 'pursuit', () => g.ui.show('pursuitsetup')), b('Car football', 'football', () => g.ui.show('footballsetup'))],
      b('Recover car', 'recover', () => { s.roam.recover(); s.resume(); }), b('Photo mode', 'photo', () => g.ui.show('roamphoto')),
      b('Settings', 'settings', () => g.ui.show('settings', { from: 'roampause' })), b('Leave Valmora', 'quit', () => g.quitRoam())),
      h('div.pauseside', {}, stepper('Radio', 'radio', STATIONS.map((x) => ({ value: x.id, label: x.name })), s.station, (v) => s.setStation(v)),
        h('table.controls', {}, h('tbody', {}, [['Drive', '↑ ↓ ← →', 'RT LT, stick'], ['Nitro (hold)', K(g, 'nitro'), 'A'], ['Handbrake (drift)', K(g, 'handbrake'), 'B'], ['Start or use', K(g, 'interact'), 'X'], ['Map', K(g, 'map'), 'Back'], ['Taxi shift', K(g, 'taxi'), 'L3'], ['Photo mode', K(g, 'photo'), 'R3'], ['Recover', K(g, 'recover'), 'D-pad up'], ['Radio', K(g, 'radio'), 'D-pad down'], ['Horn', K(g, 'horn'), 'LB'], ['Camera', K(g, 'camera'), 'Y']].map(([a, k, p]) => h('tr', {}, h('td', {}, a), h('td', {}, h('kbd.k', {}, k), h('kbd.p', {}, p))))))), hints(...NAV)),
    back: go, start: go,
  };
}

// ---------- full map ----------
const GROUPS = [['races', 'Street races', ['race']], ['skills', 'Speed, drift, jumps', ['speedtrap', 'driftzone', 'jump']], ['places', 'Places and garages', ['landmark', 'viewpoint', 'garage']], ['finds', 'Collectibles', ['collectible']], ['play', 'Stadium, taxi, chases', ['football', 'taxi_waiting', 'taxi', 'pursuit', 'police', 'hideout']]];
const PLACES = ['landmark', 'viewpoint', 'garage'], CAN_TRAVEL = [...PLACES, 'football'], LIVE = ['waypoint', 'taxi_drop', 'checkpoint', 'finish', 'suspect', 'warden', 'hidearea'];
const hidden = new Set();            // filters keep their setting between visits
export function roammap(g) {
  const s = g.session; if (!s) return gone(g);
  const P = s.player, R = s.chart, close = () => s.resume(), A = s.act.state;
  const cv = h('canvas.mapcv'), area = h('div.maparea', { tabindex: 0, 'data-action': 'map-area', 'data-autofocus': true, role: 'application', 'aria-label': 'Map of Valmora. Arrows move, Enter picks a spot.' }, cv, h('i.cross'));
  const info = h('div.mapinfo'), chips = h('div.mapfilters');
  let cx = P.pos.x, cz = P.pos.z, z = 0.42, sel = null, drag = null, moved = 0, hover = null;
  const shown = () => A.markers.filter((m) => !LIVE.includes(m.type) && !(m.type === 'collectible' && m.discovered === false) && !hidden.has(GROUPS.find((x) => x[2].includes(m.type))?.[0]));
  const size = () => { const r = area.getBoundingClientRect(); return [r.width, r.height, r]; };
  const toWorld = (x, y) => { const [W, H] = size(); return [cx + (x - W / 2) / z, cz + (y - H / 2) / z]; };
  const find = (x, zz, px) => { let b = null, bd = (px / z) ** 2; for (const m of shown()) { const d = (m.x - x) ** 2 + (m.z - zz) ** 2; if (d < bd) { bd = d; b = m; } } return b; };
  const label = (m) => (m.discovered === false && PLACES.includes(m.type) ? `Unvisited ${PIN[m.type].n.toLowerCase()}` : m.name || m.title || PIN[m.type]?.n || 'Marked spot');
  const panel = () => {
    const travel = sel?.m && CAN_TRAVEL.includes(sel.m.type) && sel.m.discovered !== false, busy = !!(A.active || A.taxi || A.football || A.pursuit);
    const deny = () => g.ui.toast('Finish what you are doing first');
    fill(info, sel ? [h('p.region', {}, sel.m ? PIN[sel.m.type]?.n || '' : 'Open ground'), h('h2', {}, sel.m ? label(sel.m) : 'Marked spot'), h('p.blurb', {}, `${dist(Math.hypot(sel.x - P.pos.x, sel.z - P.pos.z))} away`), sel.m?.stars != null && ['race', 'speedtrap', 'driftzone', 'jump', 'football'].includes(sel.m.type) && stars(sel.m.stars)]
      : [h('p.region', {}, 'You are here'), h('h2', {}, s.regionName || 'Valmora'), h('p.blurb', {}, 'Pick any spot to plan a route or travel there.')],
      h('div.mapbtns', {}, sel && btn('Set waypoint', 'waypoint', () => { if (busy) { deny(); return; } s.setWaypoint(sel.x, sel.z, sel.m ? label(sel.m) : 'Marked spot'); close(); }, { cls: 'primary', locked: busy }),
        travel && btn('Travel there', 'travel', () => { if (busy) { deny(); return; } s.travel(sel.m); close(); }, { locked: busy }),
        !busy && ['pursuit', 'police', 'hideout'].includes(sel?.m?.type) && btn('Set up a chase', 'pursuit', () => { s.chaseSide = sel.m.side || (sel.m.type === 'hideout' || /^ho/.test(sel.m.id) ? 'robber' : 'cop'); g.ui.show('pursuitsetup'); }),
        s.waypoint && btn('Clear waypoint', 'clear', () => { s.setWaypoint(null); s.waypoint = null; g.ui.refocus(panel); })));
  };
  const drawChips = () => fill(chips, h('p', {}, 'Show'), GROUPS.map(([id, l, types]) => btn(l, 'filter', () => { hidden.has(id) ? hidden.delete(id) : hidden.add(id); g.ui.refocus(drawChips); }, { id, cls: `filt ${hidden.has(id) ? '' : 'on'}`, 'aria-pressed': String(!hidden.has(id)), icon: h('i.dot', { style: { background: PIN[types[0]].c } }) })));
  const pick = (x, zz, px = 20) => { const m = find(x, zz, px); sel = m ? { x: m.x, z: m.z, m } : { x, z: zz, m: null }; g.audio.ui('move'); panel(); };
  const zoomBy = (k, x, y) => { const [W, H] = size(), a = toWorld(x ?? W / 2, y ?? H / 2); z = clamp(z * k, 0.12, 2.6); const b = toWorld(x ?? W / 2, y ?? H / 2); cx += a[0] - b[0]; cz += a[1] - b[1]; };
  area.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; moved = 0; area.setPointerCapture(e.pointerId); });
  area.addEventListener('pointermove', (e) => {
    const r = size()[2];
    if (drag) { const dx = e.clientX - drag[0], dy = e.clientY - drag[1]; moved += Math.abs(dx) + Math.abs(dy); if (moved > 5) { cx -= dx / z; cz -= dy / z; } drag = [e.clientX, e.clientY]; } else hover = find(...toWorld(e.clientX - r.left, e.clientY - r.top), 16);
    area.classList.toggle('hot', !!hover);
  });
  area.addEventListener('pointerup', (e) => { const r = size()[2]; if (drag && moved <= 5) pick(...toWorld(e.clientX - r.left, e.clientY - r.top)); drag = null; });
  area.addEventListener('wheel', (e) => { e.preventDefault(); const r = size()[2]; zoomBy(Math.exp(-e.deltaY * 0.0014), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  const key = (e) => { if (!e.repeat && g.input.keys.map.includes(e.code)) close(); };
  const onMap = () => document.activeElement === area;
  const FONT = '"Avenir Next Condensed","Barlow Condensed","Roboto Condensed","Arial Narrow",sans-serif';
  const draw = () => {
    const [W, H] = size(); if (!W) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    cx = clamp(cx, R.x0, R.x0 + R.w); cz = clamp(cz, R.z0, R.z0 + R.d);
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.fillStyle = '#17224f'; c.fillRect(0, 0, W, H);
    c.save(); c.translate(W / 2, H / 2); c.scale(z, z); c.translate(-cx, -cz); drawChart(c, R, 1 / z, { minWidth: 1.6 }); s.drawFound(c, 1 / z); drawRoute(c, A.route, 1 / z); c.restore();
    const at = (x, zz) => [(x - cx) * z + W / 2, (zz - cz) * z + H / 2], fs = clamp(H / 46, 11, 22);
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    const k = clamp(H / 62, 9, 17) * clamp(0.75 + z * 0.5, 0.8, 1.15);
    for (const m of shown()) { const [x, y] = at(m.x, m.z); if (x < -20 || y < -20 || x > W + 20 || y > H + 20) continue; pin(c, m.type, x, y, k, { dim: m.discovered === false, done: m.stars >= 3, sel: sel?.m?.id === m.id, color: m.color }); }
    for (const r of s.R.regions) { const [x, y] = at(r.center.x, r.center.z); c.font = `italic 800 ${fs * 1.35}px ${FONT}`; c.globalAlpha = z > 1.1 ? 0.35 : 0.95; c.strokeStyle = '#140d38'; c.lineWidth = 4; c.strokeText(r.name, x, y); c.fillStyle = '#f3f7ff'; c.fillText(r.name, x, y); c.globalAlpha = 1; }
    if (A.pursuit) for (const m of A.markers) {
      const [x, y] = at(m.x, m.z);
      if (m.type === 'hidearea') { c.beginPath(); c.arc(x, y, m.r * z, 0, 7); c.fillStyle = '#8fa8ff40'; c.fill(); c.strokeStyle = '#8fa8ff'; c.lineWidth = 2; c.stroke(); } else if (m.type === 'suspect' || m.type === 'warden') pin(c, m.type, x, y, k * 1.15, { done: m.seen !== false, dim: m.seen === false });
    }
    if (A.waypoint) { const [x, y] = at(A.waypoint.x, A.waypoint.z); pin(c, 'waypoint', x, y, k * 1.15, { sel: true }); }
    if (sel && !sel.m) { const [x, y] = at(sel.x, sel.z); c.beginPath(); c.arc(x, y, k * 0.7, 0, 7); c.lineWidth = 3; c.strokeStyle = '#ff6a3d'; c.stroke(); }
    { const [x, y] = at(P.pos.x, P.pos.z); arrow(c, x, y, P.heading, k * 1.1); }
    if (hover && !drag) { const [x, y] = at(hover.x, hover.z), t = label(hover); c.font = `700 ${fs}px ${FONT}`; const w = c.measureText(t).width + 18, tx = clamp(x, w / 2 + 4, W - w / 2 - 4), ty = y - k * 2.3; c.fillStyle = '#f3f7ff'; c.fillRect(tx - w / 2, ty - fs * 0.8, w, fs * 1.6); c.fillStyle = '#140d38'; c.fillText(t, tx, ty); }
  };
  drawChips(); panel();
  return {
    el: h('section', {}, area, h('aside.mapside', {}, h('header', {}, btn('Close', 'back', close, { cls: 'back', icon: h('i.arr.l') }), h('h1', {}, 'Valmora')), info, chips),
      hints(['Arrows', 'Stick', 'Move'], ['+ −', 'LB RB', 'Zoom'], ['Enter', 'A', 'Pick'], ['Tab', 'X', 'Panel'], ['Esc', 'B', 'Close'])),
    back: () => (onMap() ? close() : area.focus({ preventScroll: true })), start: close,
    enter: () => addEventListener('keydown', key), leave: () => removeEventListener('keydown', key),
    action(a) {
      if (a === 'alt') { if (onMap()) (info.querySelector('button') || chips.querySelector('button')).focus(); else area.focus(); return true; }
      if (!onMap()) { if (a === 'left') { area.focus({ preventScroll: true }); return true; } return false; }
      if (['up', 'down', 'left', 'right'].includes(a)) return true;           // the map pans in tick()
      if (a === 'ok') { pick(cx, cz, 34); info.querySelector('button')?.focus({ preventScroll: true }); return true; }
      return false;
    },
    tick(dt) {
      if (onMap()) {
        const d = g.input.down, L = g.input.look, on = (...k) => (k.some((c) => d.has(c)) ? 1 : 0), v = (620 / z) * dt;
        cx += (on('ArrowRight', 'KeyD') - on('ArrowLeft', 'KeyA') + L.x) * v; cz += (on('ArrowDown', 'KeyS') - on('ArrowUp', 'KeyW') + L.y) * v;
        const k = on('Equal', 'NumpadAdd', 'KeyE') - on('Minus', 'NumpadSubtract', 'KeyQ') + L.zoom; if (k) zoomBy(Math.exp(k * dt * 1.8));
      }
      draw();
    },
  };
}

// ---------- photo mode ----------
export function roamphoto(g) {
  const s = g.session; if (!s) return gone(g);
  const can = typeof s.world.setPhotoCamera === 'function', c = { yaw: 2.6, pitch: 0.18, dist: 8, height: 1, fov: 45, roll: 0 }, close = () => s.resume();
  const area = h('div.photoarea', { tabindex: 0, 'data-action': 'photo-area', 'data-autofocus': true, role: 'application', 'aria-label': 'Photo view. Arrows turn the camera.' });
  let drag = null, shy = false;
  const on = () => document.activeElement === area, apply = () => can && s.world.setPhotoCamera({ ...c });
  const spin = (dx, dy) => { c.yaw += dx; c.pitch = clamp(c.pitch + dy, -0.12, 1.35); };
  const zoom = (k) => { c.dist = clamp(c.dist * k, 3, 60); };
  area.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; area.setPointerCapture(e.pointerId); });
  area.addEventListener('pointermove', (e) => { if (!drag) return; spin(-(e.clientX - drag[0]) * 0.006, (e.clientY - drag[1]) * 0.005); drag = [e.clientX, e.clientY]; });
  area.addEventListener('pointerup', () => { drag = null; });
  area.addEventListener('wheel', (e) => { e.preventDefault(); zoom(Math.exp(e.deltaY * 0.0012)); }, { passive: false });
  const flash = h('i.flash');
  const save = () => {
    s.world.update(s.roam.state, 0, {}); s.world.render();   // the canvas is only readable right after a render
    g.canvas.toBlob((b) => {
      if (!b) { g.ui.toast('The photo could not be saved'); return; }
      const a = h('a', { href: URL.createObjectURL(b), download: `valmora-${Date.now()}.png` });
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      g.audio.roamSound('shutter'); flash.classList.remove('go'); void flash.offsetWidth; flash.classList.add('go'); g.ui.toast('Photo saved to your downloads');
    }, 'image/png');
  };
  const sl = (l, id, k, a, b) => slider(l, id, (c[k] - a) / (b - a), (v) => { c[k] = a + v * (b - a); });
  const wx = ['auto', 'clear', 'snow', 'rain', 'fog', 'storm'].map((v) => ({ value: v, label: v[0].toUpperCase() + v.slice(1) }));
  const side = h('aside.photoside', {}, h('h1', {}, 'Photo mode'), btn('Save photo', 'save', save, { cls: 'primary' }), sl('Height', 'height', 'height', 0, 8), sl('Zoom lens', 'lens', 'fov', 80, 18), sl('Tilt', 'tilt', 'roll', -0.5, 0.5),
    s.world.setTimeOfDay && slider('Time of day', 'hour', (s.world.time ?? 12) / 24, (v) => s.world.setTimeOfDay(v * 23.99)), s.world.setWeather && stepper('Weather', 'weather', wx, 'auto', (v) => s.world.setWeather(v)), btn('Done', 'back', close));
  const el = h('section', {}, area, side, flash, hints(['Arrows', 'Stick', 'Turn'], ['+ −', 'LB RB', 'Zoom'], ['Tab', 'X', 'Panel'], ['H', 'Back', 'Hide panel'], ['F', 'A', 'Save'], ['Esc', 'B', 'Done']));
  const hide = () => { shy = !shy; el.classList.toggle('shy', shy); area.focus(); };
  const key = (e) => { if (e.repeat) return; if (e.code === 'KeyH') hide(); else if (e.code === 'KeyF') save(); };
  if (!can) g.ui.toast('The camera cannot be moved here yet');
  return {
    el, back: () => { if (shy) hide(); else if (!on()) area.focus(); else close(); }, start: save,
    enter: () => { addEventListener('keydown', key); apply(); }, leave: () => { removeEventListener('keydown', key); if (can) s.world.setPhotoCamera(null); },
    action(a) {
      if (a === 'view') { hide(); return true; }
      if (a === 'alt') { if (shy) hide(); if (on()) side.querySelector('button').focus(); else area.focus(); return true; }
      if (!on()) return false;
      if (a === 'ok') { save(); return true; }
      return ['up', 'down', 'left', 'right'].includes(a);
    },
    tick(dt) {
      if (on()) {
        const d = g.input.down, L = g.input.look, k = (...n) => (n.some((x) => d.has(x)) ? 1 : 0);
        spin((k('ArrowRight', 'KeyD') - k('ArrowLeft', 'KeyA') + L.x + L.rx) * dt * 1.6, (k('ArrowUp', 'KeyW') - k('ArrowDown', 'KeyS') - L.y - L.ry) * dt);
        const q = k('Minus', 'NumpadSubtract', 'KeyQ') - k('Equal', 'NumpadAdd', 'KeyE') - L.zoom; if (q) zoom(Math.exp(q * dt * 1.5));
      }
      apply();
    },
  };
}

// ---------- garage in the open world ----------
export function roamcars(g) {
  const s = g.session; if (!s) return gone(g);
  const own = CARS.filter((c) => g.profile.ownedCars.includes(c.id)), close = () => s.resume(), spec = h('div.spec');
  const show = (c) => fill(spec, h('p.region', {}, s.garagePrompt?.title || 'Garage'), h('h2', {}, c.name), h('p.blurb', {}, c.tagline), c.skill?.name && h('p.lead', {}, `${c.skill.name}: ${c.skill.desc || ''}`));
  show(g.car(s.carId));
  return {
    el: h('section', {}, h('header.top', {}, btn('Back', 'back', close, { cls: 'back', icon: h('i.arr.l') }), h('h1', {}, 'Change car')), spec, h('div.ownlist', {}, own.map((c) => btn(c.name, 'car', async () => {
      s.setCar(c.id); close(); s.hud.message(`Now driving the ${c.name}`, 'good');
      g.profile = { ...g.profile, selectedCar: c.id }; const p = await g.api.saveSettings(g.profile, { selectedCar: c.id }); if (p) g.profile = p;
    }, { id: c.id, cls: `chip ${c.id === s.carId ? 'sel' : ''} ${isSpecial(c) ? 'special' : ''}`, focus: c.id === s.carId, icon: h('i.sw', { style: { background: g.carColor(c.id) } }), sub: c.id === s.carId ? 'Driving' : isSpecial(c) ? 'Special' : `Tier ${c.tier}`, choice: true, onfocus: () => show(c) }))), hints(...NAV)),
    back: close,
  };
}

// ---------- results ----------
const payLine = (g, reward) => {
  const cr = h('b', {}, '…'), more = h('div');
  Promise.resolve(reward).then((r) => { cr.textContent = r?.rewards ? `+${money(r.rewards.credits)}` : '–'; if (r?.rewards?.credits) g.audio.ui('buy'); fill(more, r?.rewards?.unlocks?.map((u) => h('p.flag', {}, unlockText(u))), !r?.rewards && h('p.err', {}, 'This result could not be saved.')); });
  return [h('div.cr', {}, h('i.coin'), cr), more];
};
const facts = (lines = []) => h('dl', {}, lines.map(([a, b]) => h('div', {}, h('dt', {}, a), h('dd', {}, String(b)))));

export function roamresult(g, { event: e, reward }) {
  const s = g.session, r = e.result, go = () => (s ? s.resume() : g.ui.show('menu')), pos = r.details?.position;
  return {
    el: h('section', {}, h('div.rr', {}, h('p.region', {}, `Street race: ${e.title}`), h('h1', { class: pos === 1 ? 'win' : '' }, pos === 1 ? 'You win' : pos ? `${ord(pos)} place` : 'Finished'), h('div.bigstars', {}, [0, 1, 2].map((i) => h('i', { class: i < r.stars ? 'on' : '' }))),
      facts(e.lines?.length ? e.lines : [['Time', fmtTime(r.score)]]), payLine(g, reward), h('div.rowbtns', {}, btn('Keep driving', 'continue', go, { cls: 'primary', focus: true }), s && btn('Race again', 'retry', () => { go(); s.begin(r.id); }))), hints(...NAV)),
    back: go,
  };
}

export function taxisummary(g, { summary: t, reward }) {
  const s = g.session, go = () => { s?.endTaxi(); if (s) s.resume(); else g.ui.show('menu'); };
  const lines = t.lines?.length ? t.lines : [['Rides', t.fares], ['Walked out', t.lost ?? 0], ['Longest chain', `×${t.bestCombo || 0}`], ['Tips', money(t.tips)], ['Best shift', money(t.best)]];
  return {
    el: h('section', {}, h('div.docket', {}, h('p.region', {}, 'Marmot Cabs, end of shift'), h('div.dk-top', {}, h('div', {}, h('small', {}, 'On the meter'), h('h1', {}, money(t.earned))), h('div.grade', { class: String(t.grade || '').length > 2 ? 'words' : '' }, h('small', {}, 'Grade'), h('b', {}, t.grade || '–'))),
      t.isBest && h('p.flag', {}, 'Your best shift so far'), t.line && h('p.lead', {}, `“${t.line}”`), facts(lines), t.rank && h('p.rk', {}, `Rank: ${t.rank.name || t.rank}`), t.earned > 0 && payLine(g, reward),
      h('div.rowbtns', {}, btn('Hand back the cab', 'continue', go, { cls: 'primary', focus: true }), s && btn('Another shift', 'again', () => { s.endTaxi(); s.resume(); s.startTaxi(); }))), hints(...NAV)),
    back: go,
  };
}

// ---------- football ----------
export function footballsetup(g) {
  const s = g.session; if (!s) return gone(g);
  const close = () => s.resume(), o = s.matchOpts ||= { size: 2, difficulty: g.settings.difficulty }, rules = h('ul.rules');
  const back = () => fill(rules, h('li', {}, 'Push the ball into the far goal. Three minutes, most goals wins.'));
  import('../../roam/football.js').then((m) => (m.FOOTBALL_RULES?.length ? fill(rules, m.FOOTBALL_RULES.map((x) => h('li', {}, x))) : back())).catch(back);
  return {
    el: h('section', {}, h('div.fb-set', {}, h('p.region', {}, s.prompt?.title || 'The stadium'), h('h1', {}, 'Car football'), stepper('Players', 'size', [1, 2, 3].map((n) => ({ value: n, label: `${n} against ${n}` })), o.size, (v) => { o.size = v; }), stepper('Rivals', 'difficulty', DIFFICULTIES.map((d) => ({ value: d.id, label: d.name })), o.difficulty, (v) => { o.difficulty = v; }), rules,
      h('div.rowbtns', {}, btn('Kick off', 'kickoff', () => { s.resume(); s.startFootball(o); }, { cls: 'primary', focus: true }), btn('Not now', 'back', close))), hints(['← →', '← →', 'Change'], ...NAV)),
    back: close,
  };
}
export function footballresult(g, { event: e, reward, match }) {
  const s = g.session, d = e.result.details || {}, [a, b] = match?.teams || [], go = () => { s?.stopActivity(); if (s) s.resume(); else g.ui.show('menu'); };
  const won = d.won ?? d.goalsFor > d.goalsAgainst;
  const team = (t, n) => h('div.fb-team', { style: { '--tc': t?.color } }, h('span', {}, t?.name || ''), h('b', {}, n));
  return {
    el: h('section', {}, h('div.rr.fb-res', {}, h('p.region', {}, d.overtime ? 'Full time, after extra time' : 'Full time'), h('h1', { class: won ? 'win' : '' }, won ? 'You win' : d.goalsFor === d.goalsAgainst ? 'A draw' : 'Beaten'), h('div.fb-score', {}, team(a, d.goalsFor), team(b, d.goalsAgainst)), facts(e.lines?.filter((x) => x[0] !== 'Score')), payLine(g, reward),
      h('div.rowbtns', {}, btn('Keep driving', 'continue', go, { cls: 'primary', focus: true }), s && btn('Rematch', 'again', () => { go(); s.startFootball(s.matchOpts); }))), hints(...NAV)),
    back: go,
  };
}

// ---------- cops and robbers ----------
export function pursuitsetup(g) {
  const s = g.session; if (!s) return gone(g);
  const close = () => s.resume(), o = s.chaseOpts ||= { side: 'cop', count: 3, difficulty: g.settings.difficulty }, rules = h('ul.rules'), who = h('p.lead');
  if (s.chaseSide) { o.side = s.chaseSide; s.chaseSide = null; }
  let text = null; const slot = h('div');
  // Each side keeps its own best.
  const best = h('p.cc-next');
  const paint = () => {
    const id = `pursuit-${o.side}`, b = siteBests(g.profile, id), st = g.profile?.roam?.sites?.[id]?.stars || 0;
    fill(best, b.best == null && b.before == null ? 'No result on this side yet' : [stars(st), b.best != null ? ` Your best: ${money(b.best)} points` : ` Before the speed limit: ${money(b.before)} points`]);
    who.textContent = o.side === 'cop' ? 'You are a Valmora Road Warden. Stop every Magpie before the clock runs out.' : 'You are a Magpie. Keep out of the Wardens’ reach until the clock runs out.';
    fill(slot, stepper(o.side === 'cop' ? 'Magpies to stop' : 'Wardens after you', 'count', [1, 2, 3, 4, 5, 6].map((n) => ({ value: n, label: String(n) })), o.count, (v) => { o.count = v; }));
    fill(rules, (text?.[o.side] || []).map((x) => h('li', {}, x)));
  };
  import('../../roam/pursuit.js').then((m) => { text = m.PURSUIT_RULES; paint(); }).catch((e) => console.warn('chase rules', e.message));
  paint();
  return {
    el: h('section', {}, h('div.fb-set', {}, h('p.region', {}, 'Wardens and Magpies'), h('h1', {}, 'Cops and Robbers'), who, stepper('Your side', 'side', [{ value: 'cop', label: 'Cop' }, { value: 'robber', label: 'Robber' }], o.side, (v) => { o.side = v; paint(); }), best, slot,
      stepper('Rivals', 'difficulty', DIFFICULTIES.map((d) => ({ value: d.id, label: d.name })), o.difficulty, (v) => { o.difficulty = v; }), rules,
      h('div.rowbtns', {}, btn('Start the chase', 'startchase', () => { s.resume(); s.startPursuit(o); }, { cls: 'primary', focus: true }), btn('Not now', 'back', close))), hints(['← →', '← →', 'Change'], ...NAV)),
    back: close,
  };
}
export function pursuitresult(g, { event: e, reward, summary: m }) {
  const s = g.session, r = e.result, d = r.details || {}, cop = d.side === 'cop', won = m?.won ?? (cop ? d.caught >= d.total : !!d.escaped), go = () => { s?.stopActivity(); if (s) s.resume(); else g.ui.show('menu'); };
  const lines = e.lines?.length ? e.lines : m?.lines || (cop ? [['Stopped', `${d.caught} of ${d.total}`]] : []);
  return {
    el: h('section', {}, h('div.rr', {}, h('p.region', {}, cop ? 'Cops and Robbers, as a Warden' : 'Cops and Robbers, as a Magpie'), h('h1', { class: won ? 'win' : '' }, cop ? (won ? 'All stopped' : 'Time is up') : won ? 'You got away' : 'Caught'), h('div.bigstars', {}, [0, 1, 2].map((i) => h('i', { class: i < r.stars ? 'on' : '' }))),
      m?.line && h('p.lead', {}, m.line), facts(lines), payLine(g, reward), h('div.rowbtns', {}, btn('Keep driving', 'continue', go, { cls: 'primary', focus: true }), s && btn('Again', 'again', () => { go(); s.startPursuit(s.chaseOpts); }), s && btn('Swap sides', 'swap', () => { go(); const o = s.chaseOpts ||= { count: 3, difficulty: g.settings.difficulty }; o.side = cop ? 'robber' : 'cop'; s.startPursuit(o); }))), hints(...NAV)),
    back: go,
  };
}
