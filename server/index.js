import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.PORT || 5173);
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  console.error(`PORT must be a number from 0 to 65535, got "${process.env.PORT}"`);
  process.exit(1);
}
const dataDir = path.resolve(process.env.ALPENGLOW_DATA_DIR || path.join(root, 'data'));
// Only this computer can connect unless HOST says otherwise. The Docker image sets 0.0.0.0, and compose.yaml keeps the port local.
const host = process.env.HOST || '127.0.0.1';
const allowedHosts = (process.env.ALPENGLOW_ALLOWED_HOSTS || '').split(',').map((h) => h.trim()).filter(Boolean);
const server = await createApp({ root, dataDir, allowedHosts });
server.on('error', (err) => {
  console.error(err.code === 'EADDRINUSE' ? `Port ${port} is already in use. Try: PORT=${port + 1} npm start` : err);
  process.exit(1);
});
server.listen(port, host, () => console.log(`ALPENGLOW GP running at http://localhost:${server.address().port}`));

function stop() {
  server.close(() => process.exit(0));      // lets in-flight requests (and their writes) finish
  server.closeIdleConnections();
  setTimeout(() => process.exit(0), 2000).unref();
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
