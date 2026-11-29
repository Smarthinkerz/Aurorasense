import http from 'node:http';
import { createApp } from './app.js';
import { config } from './config.js';
import { db } from './db.js';
import { attachRealtime } from './realtime.js';

const app = createApp();
const server = http.createServer(app);

attachRealtime(server);

server.listen(config.port, () => {
  console.log(`AuroraSense API listening on :${config.port} (${config.nodeEnv})`);
});

process.on('SIGTERM', () => {
  server.close();
  db.close();
  process.exit(0);
});
