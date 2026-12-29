// npm run pack: makes a zip of the game that is safe to send to other people.
// Only the files listed here go in, so saves (data/), backups/ and private notes cannot slip through.
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateRawSync } from 'node:zlib';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NAME = 'alpenglow-gp';
const INCLUDE = ['package.json', 'package-lock.json', 'README.md', 'Dockerfile', 'compose.yaml', '.dockerignore', 'docs/Instructions.md',
  'server', 'shared', 'public', 'tests',
  // The part of three.js the game uses, so friends do not have to install anything but Node.
  'node_modules/three/package.json', 'node_modules/three/LICENSE', 'node_modules/three/build', 'node_modules/three/examples/jsm'];
// Checks of the zip and the website themselves: they only make sense in the project folder.
const OWN_TOOLS = /^tests\/helpers\/(zip|web)-check\.mjs$/;
const SKIP = /(^|\/)(\.DS_Store|shots|data|backups|.*\.(log|zip|corrupt|tmp))(\/|$)/;

const START_MAC = `#!/bin/sh
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "Please install Node.js first (the LTS version, from https://nodejs.org), then open this file again."
  read -r _; exit 1
fi
(sleep 2; open "http://localhost:5173" 2>/dev/null || xdg-open "http://localhost:5173" 2>/dev/null) &
exec node server/index.js
`;
const START_WINDOWS = `@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Please install Node.js first, the LTS version, from https://nodejs.org and open this file again.
  pause
  exit /b 1
)
start "" http://localhost:5173
node server\\index.js
pause
`;

async function collect(rel) {
  if (SKIP.test(rel) || OWN_TOOLS.test(rel)) return [];
  const full = path.join(root, rel);
  let entries;
  try { entries = await readdir(full, { withFileTypes: true }); }
  catch (err) { if (err.code !== 'ENOTDIR') throw new Error(`${rel} is missing. Run "npm install" first.`); return [[rel, await readFile(full)]]; }
  // Links are left out: they could point outside the project.
  const parts = await Promise.all(entries.filter((e) => !e.isSymbolicLink()).map((e) => collect(`${rel}/${e.name}`)));
  return parts.flat();
}

/** A plain zip file: local headers with data, the central directory, the end record. */
function zip(files) {
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const out = [], directory = []; let offset = 0;
  for (const { name, data, executable } of files) {
    const id = Buffer.from(name), body = deflateRawSync(data, { level: 9 });
    const shared = Buffer.alloc(26);
    shared.writeUInt16LE(20, 0); shared.writeUInt16LE(0x0800, 2); shared.writeUInt16LE(8, 4); shared.writeUInt16LE(time, 6); shared.writeUInt16LE(date, 8);
    shared.writeUInt32LE(crc32(data), 10); shared.writeUInt32LE(body.length, 14); shared.writeUInt32LE(data.length, 18); shared.writeUInt16LE(id.length, 22);
    out.push(Buffer.from('PK\x03\x04', 'latin1'), shared, id, body);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(((executable ? 0o100755 : 0o100644) << 16) >>> 0, 6); tail.writeUInt32LE(offset, 10);
    directory.push(Buffer.from('PK\x01\x02\x14\x03', 'latin1'), shared, tail, id);
    offset += 4 + shared.length + id.length + body.length;
  }
  const list = Buffer.concat(directory), end = Buffer.alloc(22);
  end.write('PK\x05\x06', 'latin1'); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(list.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...out, list, end]);
}

const files = (await Promise.all(INCLUDE.map(collect))).flat().map(([rel, data]) => ({ name: `${NAME}/${rel}`, data }));
// The name of this computer's user has no business in somebody else's copy.
const user = path.basename(homedir()).toLowerCase();
const leak = user.length > 3 && files.find((f) => !f.name.includes('/node_modules/') && f.data.toString('latin1').toLowerCase().includes(user));
if (leak) { console.error(`Not packed: ${leak.name} contains the name of this computer's user`); process.exit(1); }
files.push({ name: `${NAME}/start-mac.command`, data: Buffer.from(START_MAC), executable: true },
  { name: `${NAME}/start-windows.bat`, data: Buffer.from(START_WINDOWS.replaceAll('\n', '\r\n')) });
files.sort((a, b) => (a.name < b.name ? -1 : 1));
const target = path.resolve(process.argv[2] || path.join(root, 'dist', `${NAME}.zip`));
await mkdir(path.dirname(target), { recursive: true });
const bytes = zip(files);
await writeFile(target, bytes);
console.log(`${target}\n${files.length} files, ${(bytes.length / 1e6).toFixed(1)} MB. No saves are inside.`);
