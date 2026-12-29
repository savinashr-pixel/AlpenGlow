// npm run web:preview: serves web-dist/ on this computer only, in a subfolder like many hosts do, with no game server behind it.
//   PORT=5195 node tools/preview-web.mjs [folder]      then open http://localhost:5195/alpenglow/
import { existsSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serveStatic } from '../server/static.js';

const dir = path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), '../web-dist'));
const port = Number(process.env.PORT || 5195);
const BASE = '/alpenglow/';
if (!existsSync(path.join(dir, 'index.html'))) { console.error(`${dir} has no website yet. Run "npm run web" first.`); process.exit(1); }

const server = http.createServer(async (req, res) => {
  try {
    const url = req.url.split('?')[0];
    if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(req.headers.host ?? '')) { res.writeHead(403); return res.end('Forbidden host'); }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }); return res.end(); }
    // Like common hosts: a folder address without its slash is sent on to the one with it.
    const folder = url === '/' || url === BASE.slice(0, -1) ? BASE : url === `${BASE}play` ? `${BASE}play/` : null;
    if (folder) { res.writeHead(302, { Location: folder }); return res.end(); }
    await serveStatic([{ prefix: BASE, dir }], req, res, url);
  } catch (err) { console.error(err); res.destroy(); }
});
server.on('error', (err) => { console.error(err.code === 'EADDRINUSE' ? `Port ${port} is already in use` : err); process.exit(1); });
server.listen(port, '127.0.0.1', () => console.log(`Website preview: http://localhost:${server.address().port}${BASE}`));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { server.close(() => process.exit(0)); server.closeAllConnections(); });
