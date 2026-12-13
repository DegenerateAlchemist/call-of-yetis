import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { WebSocketServer } from 'ws';
import type { ClientMessage } from '../src/shared/types';
import { mountGasBooth } from './gasBooth';
import { passSettings } from './pass';
import type { Room } from './room';
import { Rooms } from './rooms';

try {
  process.loadEnvFile();
} catch {
  // no .env file: a host sets these itself and everything has a default
}
const PORT = Number(process.env.PORT || 8080);
const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4096 });
const rooms = new Rooms();
const corsOrigin = (process.env.CORS_ORIGIN || '*').trim();

app.use('/api', (req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', corsOrigin);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

const pass = passSettings();
app.get('/api/pass', (_req, res) => {
  res.json(pass);
});

mountGasBooth(app);

const dist = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(dist)) {
  // built code has a hash in its name and may be kept; everything else is checked with the server each time
  app.use(express.static(dist, { setHeaders: (res, file) => { res.setHeader('Cache-Control', /-[\w-]{8}\.(js|css|woff2?)$/.test(file) ? 'public, max-age=31536000, immutable' : 'no-cache'); } }));
  app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

wss.on('connection', (ws) => {
  let seat: { room: Room; playerId: string } | null = null;
  ws.on('message', (raw) => {
    let msg: ClientMessage;
    try {
      msg = JSON.parse(raw.toString()) as ClientMessage;
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'join') seat ??= rooms.join(ws, msg);
    else if (seat) seat.room.handle(seat.playerId, msg);
  });
  ws.on('close', () => {
    seat?.room.disconnect(seat.playerId, ws);
  });
});

function shutdown() {
  rooms.dispose();
  for (const client of wss.clients) client.terminate();
  server.close(() => process.exit(0));
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

server.listen(PORT, () => console.log(`Call of Yetis server on http://localhost:${PORT}`));
