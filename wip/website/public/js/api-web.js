// Saves for the website: no server, nothing is ever sent. The same interface as Api in api.js, with the same shared
// rules, but everything lives in this browser's localStorage. Saves can be exported to a file and imported again.
import { newProfile, normalizeProfile } from '/shared/progression.js';
import { RULES } from '/shared/catalog.js';
import { applyLocal, validName } from './api.js';
import { SAVE_TAG, readSaveFile, cleanProfile, cleanBoard, cleanGhost } from './save-file.js';

const SAVE = 'agp.web.save', KEPT = 'agp.web.kept', BOARD = 'agp.web.board', GHOST = `agp.web.ghost.r${RULES}.`;
const uid = () => crypto.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

export class WebApi {
  constructor() {
    this.offline = false; this.onSync = () => {}; this.onStatus = () => {}; this.onTrouble = () => {};
    this.memory = new Map(); this.blocked = false;   // when the browser keeps nothing, the game still runs until the tab closes
    this.mirror = null;
    // The same game open in a second tab: follow the newest save instead of overwriting it with an old one.
    addEventListener('storage', (e) => { if (e.key === SAVE && e.newValue) { const p = this.#read(SAVE); if (p) { this.mirror = normalizeProfile(p); this.onSync(this.mirror); } } });
  }
  #read(k) { let t = null; try { t = localStorage.getItem(k); } catch { /* storage switched off */ } t ??= this.memory.get(k) ?? null; try { return JSON.parse(t); } catch { return null; } }
  #write(k, v) {
    const t = JSON.stringify(v);
    try { localStorage.setItem(k, t); this.memory.delete(k); return true; } catch { this.memory.set(k, t); if (!this.blocked) { this.blocked = true; this.onTrouble(); } return false; }
  }
  #keep(p) { this.mirror = p; this.#write(SAVE, p); return p; }
  #apply(op, body) {
    if (!this.mirror) return { ok: false, error: 'no_profile' };
    let out; try { out = applyLocal(this.mirror, { op, body }); } catch (e) { console.error('save', op, e); return { ok: false, error: String(e.message || e) }; }
    if (out.ok) this.#keep(out.profile);
    return out;
  }
  async load() {
    const saved = this.#read(SAVE), good = saved && (() => { try { return normalizeProfile(saved); } catch { return null; } })() || cleanProfile(saved);
    if (good) { this.#write(KEPT, good); return this.#keep(good); }
    // The save is missing or damaged: fall back to the copy made when the game last started well.
    const kept = cleanProfile(this.#read(KEPT));
    return kept ? this.#keep(kept) : null;
  }
  async create(name) { return validName(name) ? this.#keep(newProfile(name, `web-${uid()}`)) : null; }
  async submitResult(_p, result) {
    const r = { rules: RULES, ...result, resultId: uid() }, out = this.#apply('result', r);
    if (out.ok && r.bestLap && r.mode !== 'virus') this.#record({ trackId: r.trackId, mode: r.mode, rules: r.rules, name: this.mirror.name, carId: r.carId, bestLap: r.bestLap, totalTime: r.finished ? r.totalTime : null, ...(r.mode === 'stunt' ? { score: r.score } : {}), isYou: true });
    return out;
  }
  async submitRoam(_p, result) {
    const r = { rules: RULES, ...result, resultId: result.resultId || uid() }, out = this.#apply('roam', r);
    if (out.ok && r.type === 'taxi' && r.score > 0) this.#record({ trackId: 'taxi', name: this.mirror.name, score: r.score, fares: r.details?.fares || 0, isYou: true });
    return out;
  }
  async buyCar(_p, itemId) { return this.#apply('buy', { kind: 'car', itemId }); }
  async buyUpgrade(_p, carId, itemId) { return this.#apply('buy', { kind: 'upgrade', itemId, carId }); }
  async saveSettings(p, patch) { return p ? this.#apply('settings', patch).profile || null : null; }

  // Personal bests: the ten best runs per track, race type and rules.
  #record(e) {
    const same = (x) => x.trackId === e.trackId && x.mode === e.mode && x.rules === e.rules, all = this.#read(BOARD) || [], by = this.#order(e.trackId, e.mode);
    this.#write(BOARD, [...all.filter((x) => !same(x)), ...[...all.filter(same), e].sort(by).slice(0, 10)]);
  }
  #order(track, mode) { return track === 'taxi' || mode === 'stunt' ? (a, b) => (b.score || 0) - (a.score || 0) : (a, b) => a.bestLap - b.bestLap; }
  async leaderboard(trackId, mode = 'quickrace', rules = RULES) {
    const id = mode === 'taxi' ? 'taxi' : trackId;
    return (this.#read(BOARD) || []).filter((e) => e.trackId === id && (id === 'taxi' || (e.mode === mode && (e.rules || 1) === rules))).sort(this.#order(id, mode));
  }
  async getGhost(trackId) { return cleanGhost(this.#read(GHOST + trackId)); }
  async saveGhost(trackId, { carId, color, lapTime, dt, frames }) { const old = await this.getGhost(trackId); if (!(old && old.lapTime <= lapTime)) this.#write(GHOST + trackId, { carId, color, lapTime, dt, frames }); }

  // ---------- save files ----------
  #ghosts() { const out = {}; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith(GHOST)) { const g = cleanGhost(this.#read(k)); if (g) out[k.slice(GHOST.length)] = g; } } } catch { /* no storage */ } return out; }
  exportSave() {
    const day = new Date().toISOString().slice(0, 10), name = this.mirror.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'driver';
    return { name: `alpenglow-gp-${name}-${day}.json`, text: JSON.stringify({ game: SAVE_TAG, format: 1, saved: new Date().toISOString(), profile: this.mirror, board: cleanBoard(this.#read(BOARD)), ghosts: this.#ghosts() }) };
  }
  /** Checks a file without touching the present save: {profile, board, ghosts} or {error}. */
  readImport(text) { return readSaveFile(text); }
  /** Replaces the save with one that readImport accepted. */
  applyImport({ profile, board, ghosts }) {
    for (const t of Object.keys(this.#ghosts())) { try { localStorage.removeItem(GHOST + t); } catch { /* no storage */ } }
    for (const [t, g] of Object.entries(ghosts)) this.#write(GHOST + t, g);
    this.#write(BOARD, board);
    return this.#keep({ ...profile, id: `web-${uid()}` });
  }
}
