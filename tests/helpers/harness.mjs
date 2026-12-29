// Shared plumbing for the end-to-end tests: own server, own data folder, own Chrome.
import { spawn } from 'node:child_process';
import { mkdtemp, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const PORT = Number(process.env.E2E_PORT || 5185);
export const BASE = `http://127.0.0.1:${PORT}`;
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function startServer({ dataDir, port = PORT } = {}) {
  const base = `http://127.0.0.1:${port}`;
  // Refuse to test somebody else's server (and somebody else's saves).
  if (await fetch(base).then(() => true, () => false)) throw new Error(`port ${port} is already in use`);
  const own = !dataDir;
  if (own) dataDir = await mkdtemp(path.join(tmpdir(), 'alpenglow-e2e-'));
  const child = spawn(process.execPath, ['server/index.js'], {
    cwd: ROOT, env: { ...process.env, PORT: String(port), ALPENGLOW_DATA_DIR: dataDir }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  child.stdout.on('data', (d) => (log += d));
  child.stderr.on('data', (d) => (log += d));
  const exited = new Promise((r) => child.once('exit', r));
  for (let i = 0; ; i++) {
    if (child.exitCode !== null) throw new Error(`server exited early:\n${log}`);
    if (await fetch(base).then((r) => r.ok, () => false)) break;
    if (i > 100) { child.kill('SIGKILL'); throw new Error(`server not ready after 10 s:\n${log}`); }
    await sleep(100);
  }
  return {
    base, dataDir, log: () => log,
    async stop({ keepData = false } = {}) {
      if (child.exitCode === null && child.signalCode === null) {
        child.kill('SIGTERM');
        if (await Promise.race([exited.then(() => 'ok'), sleep(4000).then(() => 'timeout')]) === 'timeout') child.kill('SIGKILL');
        await exited;
      }
      if (own && !keepData) await rm(dataDir, { recursive: true, force: true });
    },
  };
}

export async function launchBrowser() {
  return puppeteer.launch({
    executablePath: CHROME, headless: true, protocolTimeout: 600000,
    args: ['--no-first-run', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--enable-precise-memory-info',
      '--js-flags=--expose-gc', '--ignore-gpu-blocklist', '--window-size=1280,720'],
  });
}

/** A page in its own storage context which records everything that goes wrong in it. */
export async function newPage(browser, { width = 1280, height = 720 } = {}) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width, height });
  const problems = [];
  page.on('console', (m) => { if (['error', 'warn'].includes(m.type())) problems.push({ kind: m.type(), text: m.text(), url: m.location()?.url }); });
  page.on('pageerror', (e) => problems.push({ kind: 'pageerror', text: e?.stack || String(e) }));
  page.on('requestfailed', (r) => problems.push({ kind: 'requestfailed', text: `${r.url()} ${r.failure()?.errorText}` }));
  page.on('response', (r) => { if (r.status() >= 400) problems.push({ kind: 'http', text: `${r.status()} ${r.url()}` }); });
  return { page, ctx, problems, close: () => ctx.close() };
}

export function reporter() {
  const rows = [];
  return {
    rows,
    async check(area, name, fn) {
      const t = Date.now();
      try {
        const note = await fn();
        rows.push({ area, name, ok: true, note });
        console.log(`PASS  [${area}] ${name}${note ? ` (${note})` : ''}  ${Date.now() - t} ms`);
        return true;
      } catch (e) {
        rows.push({ area, name, ok: false, note: e.message });
        console.log(`FAIL  [${area}] ${name}\n      ${String(e.message).split('\n').slice(0, 8).join('\n      ')}`);
        return false;
      }
    },
    summary() {
      const areas = {};
      for (const r of rows) { const a = (areas[r.area] ??= { pass: 0, fail: 0 }); r.ok ? a.pass++ : a.fail++; }
      console.table(areas);
      return rows.filter((r) => !r.ok).length;
    },
  };
}

export const shotDir = process.env.E2E_SHOTS || path.join(tmpdir(), 'alpenglow-shots');
export async function shot(page, name) {
  await mkdir(shotDir, { recursive: true });
  const f = path.join(shotDir, `${name}.png`);
  await page.screenshot({ path: f });
  return f;
}
