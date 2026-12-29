import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import path from 'node:path';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json',
};

/** Map a raw (still encoded) URL path to a file inside one of the mounts, or null. */
export async function resolveStatic(mounts, rawPath) {
  let p;
  try { p = decodeURIComponent(rawPath); } catch { return null; }
  if (/[\0\\]/.test(p)) return null;
  const mount = mounts.find((m) => p.startsWith(m.prefix));
  if (!mount) return null;
  let rel = p.slice(mount.prefix.length);
  if (rel === '' || rel.endsWith('/')) rel += 'index.html';
  // No empty segments, "..", or dotfiles.
  if (rel.split('/').some((seg) => seg === '' || seg.startsWith('.'))) return null;
  if (!Object.hasOwn(TYPES, path.extname(rel).toLowerCase())) return null;
  try {
    const root = await realpath(mount.dir);
    const file = await realpath(path.join(root, rel)); // resolves symlinks before the containment check
    if (!file.startsWith(root + path.sep)) return null;
    const info = await stat(file);
    return info.isFile() ? { file, info } : null;
  } catch { return null; }
}

export async function serveStatic(mounts, req, res, rawPath) {
  const hit = await resolveStatic(mounts, rawPath);
  if (!hit) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Not found');
  }
  const etag = `W/"${hit.info.size.toString(16)}-${Math.floor(hit.info.mtimeMs).toString(16)}"`;
  const headers = { 'Content-Type': TYPES[path.extname(hit.file).toLowerCase()], ETag: etag, 'Cache-Control': 'no-cache' };
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); return res.end(); }
  headers['Content-Length'] = hit.info.size;
  res.writeHead(200, headers);
  if (req.method === 'HEAD') return res.end();
  createReadStream(hit.file).on('error', () => res.destroy()).pipe(res);
}
