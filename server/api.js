import { randomBytes } from 'node:crypto';
import { applyRaceResult, applyRoamResult, buyCar, buyUpgrade, isUnlocked, newProfile, normalizeProfile, resultRefusal } from '../shared/progression.js';
import { getMode } from '../shared/catalog.js';
import { createStore } from './store.js';
import { HttpError, asObject, checkTrack, cleanGhost, cleanKey, cleanName, cleanPreferences, cleanResult, cleanRoamResult, cleanRules, loadRoamFacts, loadTrackFacts } from './validate.js';

const BODY_LIMIT = 64 * 1024;
const GHOST_LIMIT = 1024 * 1024;
const BOARD_SIZE = 50;
const REMEMBERED_PURCHASES = 8;
const PROFILE_ID = /^[a-f0-9]{32}$/;

function readJson(req, limit) {
  // Requiring this type also stops other websites from posting here without a CORS preflight, which we never grant.
  if (!/^application\/json\s*(;|$)/i.test(req.headers['content-type'] ?? '')) throw new HttpError(415, 'json_required');
  if (Number(req.headers['content-length']) > limit) throw new HttpError(413, 'too_large');
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    const onData = (c) => {
      size += c.length;
      if (size <= limit) { chunks.push(c); return; }
      req.off('data', onData); req.pause();
      reject(new HttpError(413, 'too_large'));
    };
    req.on('data', onData);
    req.on('end', () => {
      try { resolve(asObject(JSON.parse(Buffer.concat(chunks).toString('utf8')))); }
      catch (err) { reject(err instanceof HttpError ? err : new HttpError(400, 'invalid_json')); }
    });
    req.on('error', () => reject(new HttpError(400, 'aborted')));
    req.on('close', () => reject(new HttpError(400, 'aborted'))); // no effect once settled
  });
}

export async function createApi({ dataDir, roamMap }) {
  const store = await createStore(dataDir);
  const [facts, roamFacts] = await Promise.all([loadTrackFacts(), loadRoamFacts(roamMap)]);

  const checkId = (id) => { if (!PROFILE_ID.test(id)) throw new HttpError(404, 'unknown_profile'); return id; };
  async function getProfile(id) {
    const p = await store.read('profiles', checkId(id));
    if (!p) throw new HttpError(404, 'unknown_profile');
    return normalizeProfile(p); // older saves gain new fields here and are stored with their next change
  }
  /** change(profile) returns {profile, ...reply}; the new profile is saved before replying. */
  const updateProfile = (id, change) => store.lock('profiles', checkId(id), async () => {
    const before = await getProfile(id);
    const out = await change(before);
    if (out.profile !== before) await store.write('profiles', id, out.profile);
    return out;
  });

  // Times made under the speed limit live in files of their own; the older boards and ghosts stay as they are.
  const fileFor = (trackId, rules) => (rules > 1 ? `${trackId}-r${rules}` : trackId);

  const recordLap = (result, profile) => store.lock('leaderboards', fileFor(result.trackId, result.rules), async () => {
    const file = fileFor(result.trackId, result.rules);
    const board = (await store.read('leaderboards', file)) ?? {};
    const list = board[result.mode] ?? [];
    const old = list.find((e) => e.profileId === profile.id);
    const byScore = result.mode === 'stunt'; // points, more is better; every other board ranks the best lap
    if (old && (byScore ? old.score >= result.score : old.bestLap <= result.bestLap)) return;
    const entry = { profileId: profile.id, name: profile.name, carId: result.carId, bestLap: result.bestLap, ...(byScore ? { score: result.score } : {}),
      totalTime: result.finished ? result.totalTime : null, laps: result.lapTimes.length, date: new Date().toISOString() };
    board[result.mode] = [...list.filter((e) => e !== old), entry].sort((a, b) => (byScore ? b.score - a.score : a.bestLap - b.bestLap)).slice(0, BOARD_SIZE);
    await store.write('leaderboards', file, board);
  });

  const recordShift = (profile, score, { fares, shiftTime }) => store.lock('leaderboards', 'taxi', async () => {
    const list = (await store.read('leaderboards', 'taxi')) ?? [];
    const old = list.find((e) => e.profileId === profile.id);
    if (!score || (old && old.score >= score)) return;
    const entry = { profileId: profile.id, name: profile.name, score, fares, shiftTime, date: new Date().toISOString() };
    await store.write('leaderboards', 'taxi', [...list.filter((e) => e !== old), entry].sort((a, b) => b.score - a.score).slice(0, BOARD_SIZE));
  });
  // Profile ids are the only key to a save, so they are never listed. ?profile=<own id> marks the caller's row.
  const queryRules = (query) => cleanRules(query.get('rules') == null ? undefined : Number(query.get('rules')));
  const publicRows = (list, mine) => list.map(({ profileId, ...e }, i) => ({ ...e, position: i + 1, isYou: profileId === mine }));

  const routes = [
    ['POST', /^\/api\/profile$/, async ({ body }) => {
      const profile = newProfile(cleanName((await body()).name), randomBytes(16).toString('hex'));
      await store.write('profiles', profile.id, profile);
      return { profile };
    }],
    ['GET', /^\/api\/profile\/([^/]+)$/, async ({ params: [id] }) => ({ profile: await getProfile(id) })],
    ['POST', /^\/api\/profile\/([^/]+)\/result$/, async ({ params: [id], body }) => {
      const result = cleanResult(await body(), facts);
      const out = await updateProfile(id, (p) => {
        const refusal = resultRefusal(p, result);
        if (refusal) throw new HttpError(409, refusal);
        return applyRaceResult(p, result);
      });
      if (result.bestLap && result.mode !== 'virus' && !out.rewards.duplicate) await recordLap(result, out.profile);
      return out;
    }],
    ['POST', /^\/api\/profile\/([^/]+)\/roam$/, async ({ params: [id], body }) => {
      const result = cleanRoamResult(await body(), roamFacts);
      const out = await updateProfile(id, (p) => applyRoamResult(p, result));
      if (out.rewards.taxi && !out.rewards.duplicate) await recordShift(out.profile, out.rewards.taxi.score, result.details);
      return out;
    }],
    ['POST', /^\/api\/profile\/([^/]+)\/buy$/, async ({ params: [id], body }) => {
      const { kind, itemId, carId, requestId } = await body(); // any price in the body is ignored
      if (kind !== 'car' && kind !== 'upgrade') throw new HttpError(400, 'invalid_request', "kind must be 'car' or 'upgrade'");
      const key = cleanKey(requestId, 'requestId');
      return updateProfile(id, (p) => {
        const done = p.recentPurchases ?? [];
        if (key && done.includes(key)) return { profile: p, duplicate: true }; // a retry: already paid for
        const out = kind === 'car' ? buyCar(p, itemId) : buyUpgrade(p, carId, itemId);
        if (!out.ok) throw new HttpError(out.error === 'unknown_item' ? 400 : 409, out.error);
        return { profile: key ? { ...out.profile, recentPurchases: [...done, key].slice(-REMEMBERED_PURCHASES) } : out.profile };
      });
    }],
    ['PUT', /^\/api\/profile\/([^/]+)\/settings$/, async ({ params: [id], body }) => {
      const prefs = cleanPreferences(await body());
      return updateProfile(id, (p) => {
        if (prefs.selectedCar && !p.ownedCars.includes(prefs.selectedCar)) throw new HttpError(409, 'not_owned');
        const settings = { ...p.settings, ...prefs.settings };
        if (Object.keys(settings).length > 60) throw new HttpError(400, 'invalid_request', 'too many settings');
        return { profile: { ...p, settings, selectedCar: prefs.selectedCar ?? p.selectedCar, colors: { ...p.colors, ...prefs.colors },
          roam: prefs.lastPos ? { ...p.roam, lastPos: prefs.lastPos } : p.roam } };
      });
    }],
    ['GET', /^\/api\/leaderboard\/taxi$/, async ({ query }) => ({ entries: publicRows((await store.read('leaderboards', 'taxi')) ?? [], query.get('profile')) })],
    ['GET', /^\/api\/leaderboard\/([^/]+)$/, async ({ params: [trackId], query }) => {
      checkTrack(facts, trackId);
      const mode = query.get('mode') || 'quickrace';
      if (!getMode(mode)) throw new HttpError(400, 'invalid_request', 'unknown mode');
      const rules = queryRules(query);
      const list = (await store.read('leaderboards', fileFor(trackId, rules)))?.[mode] ?? [];
      return { trackId, mode, rules, entries: publicRows(list, query.get('profile')) };
    }],
    ['GET', /^\/api\/ghost\/([^/]+)$/, async ({ params: [trackId], query }) => ({ ghost: await store.read('ghosts', fileFor(checkTrack(facts, trackId), queryRules(query))) })],
    ['POST', /^\/api\/ghost\/([^/]+)$/, async ({ params: [trackId], body }) => {
      checkTrack(facts, trackId);
      const raw = await body(GHOST_LIMIT);
      const ghost = cleanGhost(raw, trackId, facts);
      const profile = await getProfile(String(raw.profileId));
      if (!profile.ownedCars.includes(ghost.carId)) throw new HttpError(409, 'not_owned');
      if (!isUnlocked(profile, 'track', trackId)) throw new HttpError(409, 'locked');
      const file = fileFor(trackId, ghost.rules);
      return store.lock('ghosts', file, async () => {
        const old = await store.read('ghosts', file);
        if (old && old.lapTime <= ghost.lapTime) return { saved: false };
        await store.write('ghosts', file, { trackId, name: profile.name, ...ghost });
        return { saved: true };
      });
    }],
  ];

  return async function handle(req, res) {
    const send = (status, data, headers = {}) => {
      const text = JSON.stringify(data);
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(text), ...headers });
      res.end(text);
    };
    try {
      const [pathname, search = ''] = req.url.split('?');
      const matches = routes.filter(([, re]) => re.test(pathname));
      if (!matches.length) throw new HttpError(404, 'not_found');
      const route = matches.find(([method]) => method === req.method);
      if (!route) return send(405, { ok: false, error: 'method_not_allowed' }, { Allow: matches.map((m) => m[0]).join(', ') });
      // Ids are never decoded: they are plain ASCII, so an encoded one simply fails validation.
      const data = await route[2]({ params: route[1].exec(pathname).slice(1), query: new URLSearchParams(search), body: (limit = BODY_LIMIT) => readJson(req, limit) });
      send(200, { ok: true, ...data });
    } catch (err) {
      if (!(err instanceof HttpError)) throw err;
      // An oversized body is not worth receiving: answer, then close the connection.
      send(err.status, { ok: false, error: err.code, ...(err.detail ? { detail: err.detail } : {}) }, err.status === 413 ? { Connection: 'close' } : {});
    }
  };
}
