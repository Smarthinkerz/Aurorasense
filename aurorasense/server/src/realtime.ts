import type http from 'node:http';
import { Server } from 'socket.io';
import { config } from './config.js';
import { datasets, users } from './db.js';
import { sessionUser, verifyToken } from './middleware/auth.js';
import { tierSpec } from './services/tiers.js';

/* ----------------------- Real-time data streaming ---------------------- */
// Clients join a dataset room; the server emits value ticks derived from the
// dataset's own distribution (mean ± stddev random walk). To connect a real
// upstream feed, replace the interval body with your source's push handler.

export function attachRealtime(server: http.Server) {
  const io = new Server(server, { cors: { origin: config.clientOrigin } });
  const streams = new Map<string, NodeJS.Timeout>();

  io.use((socket, next) => {
    try {
      const token = socket.handshake.auth?.token as string | undefined;
      if (!token) return next(new Error('unauthorized'));
      const payload = verifyToken(token);
      // The token only proves identity. The account must still exist with an
      // unchanged password (token version), and the
      // tier is read from the database so a downgrade takes effect immediately.
      const user = sessionUser(payload);
      if (!user) return next(new Error('unauthorized'));
      socket.data.userId = user.id;
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  /** Accepts either a raw id string or `{ datasetId }`; returns null for anything else. */
  function normalizeDatasetId(payload: unknown): string | null {
    if (typeof payload === 'string' && payload.length > 0 && payload.length < 64) return payload;
    if (payload && typeof payload === 'object' && typeof (payload as { datasetId?: unknown }).datasetId === 'string') {
      const id = (payload as { datasetId: string }).datasetId;
      return id.length > 0 && id.length < 64 ? id : null;
    }
    return null;
  }

  /** Stops the simulator for any dataset room that has no listeners left. */
  function stopIdleStreams() {
    for (const [datasetId, timer] of streams) {
      const room = io.sockets.adapter.rooms.get(`ds:${datasetId}`);
      if (!room || room.size === 0) {
        clearInterval(timer);
        streams.delete(datasetId);
      }
    }
  }

  io.on('connection', (socket) => {
    socket.on('stream:join', (payload: unknown) => {
      try {
        const datasetId = normalizeDatasetId(payload);
        if (!datasetId) {
          socket.emit('stream:error', { error: 'Invalid stream request.' });
          return;
        }
        const current = users.findById(socket.data.userId);
        if (!current || !tierSpec(current.tier).realtime) {
          socket.emit('stream:error', { error: 'Real-time streams are a Pro feature.' });
          return;
        }
        const dataset = datasets.findForUser(datasetId, socket.data.userId);
        if (!dataset) {
          socket.emit('stream:error', { error: 'Dataset not found.' });
          return;
        }
        socket.join(`ds:${datasetId}`);

        if (!streams.has(datasetId)) {
          const columns = JSON.parse(dataset.columns) as { name: string; kind: string; mean?: number; stddev?: number }[];
          const numeric = columns.filter((c) => c.kind === 'numeric');
          const state = new Map(numeric.map((c) => [c.name, c.mean ?? 0]));
          const timer = setInterval(() => {
            const tick: Record<string, number> = {};
            for (const c of numeric) {
              const prev = state.get(c.name) ?? 0;
              const drift = (Math.random() - 0.5) * 2 * ((c.stddev ?? 1) * 0.15 || 0.5);
              const nextVal = prev + drift;
              state.set(c.name, nextVal);
              tick[c.name] = Number(nextVal.toFixed(4));
            }
            io.to(`ds:${datasetId}`).emit('stream:tick', { datasetId, at: Date.now(), values: tick });
          }, 1000);
          streams.set(datasetId, timer);
        }
      } catch (err) {
        console.error('stream:join failed', err);
        socket.emit('stream:error', { error: 'Could not start the stream.' });
      }
    });

    socket.on('stream:leave', (payload: unknown) => {
      const datasetId = normalizeDatasetId(payload);
      if (!datasetId) return;
      socket.leave(`ds:${datasetId}`);
      stopIdleStreams();
    });

    socket.on('disconnecting', () => {
      // Rooms are only emptied after this event, so check on the next tick.
      setTimeout(stopIdleStreams, 100);
    });
  });

  const close = () => {
    for (const timer of streams.values()) clearInterval(timer);
    streams.clear();
    io.close();
  };
  /** Number of running stream simulators; exposed for tests and health checks. */
  const activeStreams = () => streams.size;
  return { io, close, activeStreams };
}
