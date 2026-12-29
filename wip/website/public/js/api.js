// Talks to the server and never loses progress when it goes away.
//
// Every change (race result, purchase, settings, new driver) goes into a persistent outbox first and is sent in
// order. If the server cannot be reached, the same shared rules apply the change to a local mirror, and the
// outbox is replayed later. A request that timed out may have worked, so entries carry ids the server de-duplicates.
// The server's profile is adopted only when the outbox is empty: an older server save never replaces newer play.
import { newProfile, normalizeProfile, applyRaceResult, applyRoamResult, buyCar, buyUpgrade, resultRefusal } from '/shared/progression.js';
import { RULES } from '/shared/catalog.js';

const ID_KEY = 'agp.profileId', LOCAL_KEY = 'agp.mirror', OUT_KEY = 'agp.outbox', BOARD_KEY = 'agp.board', GHOST_KEY = `agp.ghost.r${RULES}.`;   // ghosts from before the speed limit keep their old keys, untouched
const RETRY_MS = 10000;
const get = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode or full: memory copy still works */ } };
const uid = () => crypto.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
const enc = encodeURIComponent;

// The same change, applied to a profile without a server.
export function applyLocal(p, e) {
  if (e.op === 'result') {
    const no = resultRefusal(p, e.body);
    if (no) return { ok: false, error: no };
    return { ok: true, ...applyRaceResult(p, e.body) };
  }
  if (e.op === 'buy') return e.body.kind === 'car' ? buyCar(p, e.body.itemId) : buyUpgrade(p, e.body.carId, e.body.itemId);
  if (e.op === 'roam') return { ok: true, ...applyRoamResult(p, e.body) };
  if (e.op === 'settings') return { ok: true, profile: { ...p, ...e.body, ...(e.body.roam ? { roam: { ...p.roam, ...e.body.roam } } : {}), settings: { ...p.settings, ...e.body.settings }, colors: { ...p.colors, ...e.body.colors } } };
  return { ok: false, error: 'unknown' };
}
const mergeSettings = (a, b) => ({ ...a, ...b, ...(a.settings || b.settings ? { settings: { ...a.settings, ...b.settings } } : {}), ...(a.colors || b.colors ? { colors: { ...a.colors, ...b.colors } } : {}), ...(a.roam || b.roam ? { roam: { ...a.roam, ...b.roam } } : {}) });

export const validName = (n) => /^[\p{L}\p{M}\d _.'-]{1,20}$/u.test(n);   // same rule as the server

export class Api {
  constructor() {
    this.offline = false;
    this.outbox = get(OUT_KEY) || [];       // [{op, pid, body}]
    this.mirror = get(LOCAL_KEY); if (this.mirror) this.mirror = normalizeProfile(this.mirror);           // what the player sees: server profile + unsent changes
    this.queue = Promise.resolve();
    this.onSync = () => {};                 // (profile) after a replay reached the server
    this.onStatus = () => {};               // (offline)
    this.timeout = 4000;
    setInterval(() => { if (this.offline || this.outbox.length) this.sync(); }, RETRY_MS);
    addEventListener('online', () => this.sync());
  }
  // -> {status, body}; status 0 means unreachable: network error, timeout, or a failing server
  async call(method, path, body) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), this.timeout);
    try {
      const r = await fetch('/api' + path, { method, signal: ctl.signal, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
      const j = await r.json().catch(() => null);
      const status = !j || r.status >= 500 ? 0 : r.status;
      this.#status(status === 0);
      return { status, body: j };
    } catch { this.#status(true); return { status: 0, body: null }; } finally { clearTimeout(t); }
  }
  #status(off) { if (off !== this.offline) { this.offline = off; this.onStatus(off); } }
  #serial(fn) { const p = this.queue.then(fn, fn); this.queue = p.catch(() => {}); return p; }
  #keep(p) { if (p) { this.mirror = p; put(LOCAL_KEY, p); } return p; }
  #saveOutbox() { put(OUT_KEY, this.outbox); }

  #send(e) {
    if (e.op === 'create') return this.call('POST', '/profile', e.body);
    const [method, path] = { result: ['POST', 'result'], buy: ['POST', 'buy'], roam: ['POST', 'roam'], settings: ['PUT', 'settings'] }[e.op];
    return this.call(method, `/profile/${enc(e.pid)}/${path}`, e.body);
  }
  // Sends the outbox in order; stops at the first entry the server cannot be reached for.
  // Returns the reply to the entry `want`, if it got through.
  async #flush(want) {
    let reply = null, last = null, moved = false;
    while (this.outbox.length) {
      const e = this.outbox[0];
      const r = await this.#send(e);
      if (!r.status) break;
      if (r.status === 404 && e.op !== 'create') {
        // The server no longer has this driver. Recreate them and give the browser copy the last word on what we can.
        console.warn('profile missing on server; keeping progress in this browser');
        this.detached = e.pid; this.outbox = this.outbox.filter((x) => x.pid !== e.pid); this.#saveOutbox();
        if (e === want) reply = null;
        continue;
      }
      this.outbox.shift(); moved = true;
      if (e.op === 'create' && r.body?.profile) this.#rename(e.pid, r.body.profile.id);
      else if (e.op === 'create') console.warn('offline driver was refused', r.body);
      else if (!r.body?.ok && e !== want) console.warn('offline change was refused', e.op, r.body?.error);
      this.#saveOutbox();
      if (r.body?.profile) last = r.body.profile;
      if (e === want) reply = r.body;
    }
    if (!this.outbox.length && moved && last && last.id === this.mirror?.id) this.#keep(last);
    return { reply, moved };
  }
  #rename(from, to) {
    for (const x of this.outbox) if (x.pid === from) x.pid = to;
    if (this.mirror?.id === from) { this.#keep({ ...this.mirror, id: to }); put(ID_KEY, to); }
  }
  sync() {
    return this.#serial(async () => {
      const had = this.outbox.length;
      if (!had) { if (this.offline) await this.call('GET', `/profile/${enc(this.mirror?.id || 'ping')}`); return; }
      const { moved } = await this.#flush();
      if (moved && !this.outbox.length) this.onSync(this.mirror);
    });
  }
  #do(op, body) {
    return this.#serial(async () => {
      const pid = this.mirror.id;
      if (this.detached === pid) return this.#local({ op, pid, body });
      const tail = this.outbox[this.outbox.length - 1];
      let e = { op, pid, body };
      if (op === 'settings' && tail?.op === 'settings' && tail.pid === pid) { tail.body = mergeSettings(tail.body, body); e = tail; } else this.outbox.push(e);
      this.#saveOutbox();
      // While offline, answer at once from the local rules; the timer does the reconnecting.
      const { reply } = this.offline ? { reply: null } : await this.#flush(e);
      if (reply) return reply;
      const out = this.#local({ op, pid, body });
      if (!out.ok) { this.outbox = this.outbox.filter((x) => x !== e); this.#saveOutbox(); }   // refused by the rules: nothing to replay
      return out;
    });
  }
  #local(e) {
    const out = applyLocal(this.mirror, e);
    if (out.ok) {
      this.#keep(out.profile);
      const r = e.body;
      if (e.op === 'result' && r.finished && r.bestLap) { const b = get(BOARD_KEY) || []; b.push({ trackId: r.trackId, mode: r.mode, rules: r.rules, name: this.mirror.name, carId: r.carId, bestLap: r.bestLap, totalTime: r.totalTime, position: r.position, isYou: true }); put(BOARD_KEY, b.slice(-400)); }
    }
    return out;
  }

  async load() {
    return this.#serial(async () => {
      const id = get(ID_KEY) || this.mirror?.id;
      if (this.outbox.length) await this.#flush();
      if (this.outbox.length) return this.mirror;                 // unsent changes: the local copy is newer
      if (!id) return null;
      const r = await this.call('GET', `/profile/${enc(this.mirror?.id || id)}`);
      if (r.body?.profile) return this.#keep(r.body.profile);
      if (r.status === 404 && this.mirror) this.detached = this.mirror.id;
      return this.mirror;                                         // null asks for a driver name
    });
  }
  create(name) {
    if (!validName(name)) return Promise.resolve(null);
    return this.#serial(async () => {
      const r = await this.call('POST', '/profile', { name });
      if (r.body?.profile) { put(ID_KEY, r.body.profile.id); return this.#keep(r.body.profile); }
      if (r.status) return null;
      const pid = `local-${uid()}`;
      this.outbox.push({ op: 'create', pid, body: { name } }); this.#saveOutbox();
      put(ID_KEY, pid);
      return this.#keep(newProfile(name, pid));
    });
  }
  // `rules` marks times made under the speed limit. It is set when the result is made, so one that waited in the outbox keeps its own.
  submitResult(_p, result) { return this.#do('result', { rules: RULES, ...result, resultId: uid() }).catch((e) => ({ ok: false, error: String(e.message || e) })); }
  submitRoam(_p, result) { return this.#do('roam', { rules: RULES, ...result, resultId: result.resultId || uid() }).catch((e) => ({ ok: false, error: String(e.message || e) })); }
  buyCar(_p, itemId) { return this.#do('buy', { kind: 'car', itemId, requestId: uid() }); }
  buyUpgrade(_p, carId, itemId) { return this.#do('buy', { kind: 'upgrade', itemId, carId, requestId: uid() }); }
  async saveSettings(p, patch) { return p ? (await this.#do('settings', patch))?.profile || null : null; }

  async leaderboard(trackId, mode = 'quickrace', rules = RULES) {
    if (mode === 'taxi') return (await this.call('GET', `/leaderboard/taxi?profile=${enc(this.mirror?.id || '')}`)).body?.entries || [];
    const r = await this.call('GET', `/leaderboard/${enc(trackId)}?mode=${enc(mode)}&rules=${rules}&profile=${enc(this.mirror?.id || '')}`);
    if (r.status) return r.body?.entries || [];
    return (get(BOARD_KEY) || []).filter((e) => e.trackId === trackId && e.mode === mode && (e.rules || 1) === rules).sort((a, b) => a.bestLap - b.bestLap).slice(0, 20);
  }
  async getGhost(trackId) {
    const mine = get(GHOST_KEY + trackId), r = await this.call('GET', `/ghost/${enc(trackId)}?rules=${RULES}`), theirs = r.body?.ghost;
    return mine && !(theirs && theirs.lapTime <= mine.lapTime) ? mine : theirs || null;
  }
  async saveGhost(trackId, ghost) {
    const r = await this.call('POST', `/ghost/${enc(trackId)}`, { rules: RULES, ...ghost, profileId: this.mirror?.id });
    const old = get(GHOST_KEY + trackId);
    if (!r.status && !(old && old.lapTime <= ghost.lapTime)) put(GHOST_KEY + trackId, ghost);
  }
}
