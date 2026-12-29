// Runs the browser suites side by side: at most two browsers, each with its own server, port and data folder.
// Frame-time suites run alone afterwards, because other browsers would disturb the measurement.
//   node tests/helpers/parallel.mjs             everything
//   node tests/helpers/parallel.mjs roam taxi   only these
import { spawn } from 'node:child_process';
import { ROOT } from './harness.mjs';

const TOGETHER = ['screens', 'tracks', 'water', 'modes', 'saves', 'offline', 'pause', 'options', 'resize', 'content', 'v1saves', 'career', 'specials', 'lookalikes', 'hover', 'third', 'earned', 'roam', 'seethrough', 'activities', 'taxi', 'football', 'pursuit', 'roamui'];
const ALONE = ['memory', 'roammemory', 'fps', 'roamfps'];
const PORTS = [5185, 5190].slice(0, Number(process.env.E2E_BROWSERS) || 2);   // E2E_BROWSERS=1 on a busy machine
const asked = process.argv.slice(2);
const unknown = asked.filter((a) => !TOGETHER.includes(a) && !ALONE.includes(a));
if (unknown.length) { console.error(`unknown suite: ${unknown}`); process.exit(2); }
const pick = (l) => (asked.length ? l.filter((s) => asked.includes(s)) : l);

const failed = [];
const run = (suite, port) => new Promise((done) => {
  const t = Date.now(), c = spawn(process.execPath, ['tests/e2e.mjs', suite], { cwd: ROOT, env: { ...process.env, E2E_PORT: String(port) } });
  let out = '';
  c.stdout.on('data', (d) => (out += d)); c.stderr.on('data', (d) => (out += d));
  c.on('exit', (code) => {
    const lines = out.split('\n'), pass = lines.filter((l) => l.startsWith('PASS')).length, fail = lines.filter((l) => l.startsWith('FAIL')).length;
    // A crash, or a suite in which nothing ran, is a failure too.
    const bad = code !== 0 || fail > 0 || pass === 0;
    if (bad) failed.push(suite);
    console.log(`\n#### ${suite}: ${bad ? 'FAILED' : 'ok'}, ${pass} passed, ${fail} failed, exit ${code}, ${((Date.now() - t) / 1000).toFixed(0)} s`);
    if (bad || process.env.E2E_VERBOSE) console.log(out.trim());
    done();
  });
});
const queue = pick(TOGETHER);
await Promise.all(PORTS.map(async (port) => { while (queue.length) await run(queue.shift(), port); }));
for (const s of pick(ALONE)) await run(s, PORTS[0]);
console.log(failed.length ? `\nFAILED: ${failed.join(', ')}` : '\nall suites passed');
process.exit(failed.length ? 1 : 0);
