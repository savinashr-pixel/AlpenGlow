import http from 'node:http';
import path from 'node:path';
import { createApi } from './api.js';
import { serveStatic } from './static.js';

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

/** allowedHosts: extra names or addresses people may type to reach this server, for example '192.168.1.20'. */
export async function createApp({ root, dataDir, roamMap, allowedHosts = [] }) {
  const hosts = new Set([...LOCAL_HOSTS, ...allowedHosts.map((h) => h.toLowerCase())]);
  const mounts = [
    { prefix: '/vendor/three/', dir: path.join(root, 'node_modules/three') },
    { prefix: '/shared/', dir: path.join(root, 'shared') },
    { prefix: '/', dir: path.join(root, 'public') },
  ];
  const api = await createApi({ dataDir, roamMap });

  return http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    try {
      // Refusing foreign Host headers stops DNS-rebinding pages from reaching this local server.
      if (!hosts.has((req.headers.host ?? '').toLowerCase().replace(/:\d+$/, ''))) { res.writeHead(403); return res.end('Forbidden host'); }
      const rawPath = req.url.split('?')[0];
      if (rawPath.startsWith('/api/')) return await api(req, res);
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }); return res.end(); }
      if (rawPath === '/favicon.ico') { res.writeHead(204); return res.end(); }
      await serveStatic(mounts, req, res, rawPath);
    } catch (err) {
      console.error(err);
      if (!res.headersSent) { res.writeHead(500, { 'Content-Type': 'application/json' }); res.end('{"ok":false,"error":"server_error"}'); }
      else res.destroy();
    }
  });
}
