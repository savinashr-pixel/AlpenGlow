import { randomBytes } from 'node:crypto';
import { mkdir, open, readFile, rename, rm } from 'node:fs/promises';
import path from 'node:path';

/** JSON files under one folder. Ids are checked again here, so a caller's mistake cannot escape the folder. */
export async function createStore(dir) {
  await Promise.all(['profiles', 'leaderboards', 'ghosts'].map((d) => mkdir(path.join(dir, d), { recursive: true })));
  const fileOf = (kind, id) => {
    if (!/^[a-z0-9-]{1,64}$/.test(id)) throw new Error('Bad storage id');
    return path.join(dir, kind, `${id}.json`);
  };
  const queues = new Map();

  async function read(kind, id) {
    const file = fileOf(kind, id);
    let text;
    try { text = await readFile(file, 'utf8'); }
    catch (err) { if (err.code === 'ENOENT') return null; throw err; }
    try { return JSON.parse(text); }
    catch {
      // Keep the damaged file for inspection instead of overwriting it.
      console.error(`Damaged save moved aside: ${file}.corrupt`);
      await rename(file, `${file}.corrupt`).catch(() => {});
      return null;
    }
  }

  /** Write to a temporary file, flush, then rename: a crash leaves the old or the new file, never half of one. */
  async function write(kind, id, value) {
    const file = fileOf(kind, id);
    const tmp = `${file}.${randomBytes(6).toString('hex')}.tmp`;
    try {
      const fh = await open(tmp, 'wx', 0o600);
      try { await fh.writeFile(JSON.stringify(value)); await fh.sync(); } finally { await fh.close(); }
      await rename(tmp, file);
    } catch (err) { await rm(tmp, { force: true }); throw err; }
  }

  /** Run fn alone for this record, so read-change-write never loses an update. */
  function lock(kind, id, fn) {
    const key = `${kind}/${id}`;
    const run = (queues.get(key) ?? Promise.resolve()).then(fn);
    const tail = run.catch(() => {});
    queues.set(key, tail);
    tail.then(() => { if (queues.get(key) === tail) queues.delete(key); });
    return run;
  }
  return { read, write, lock };
}
