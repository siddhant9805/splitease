import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import pool from '../db/pool.js';
import { allowedOrigins } from '../config.js';
import { clearNets } from './netsCache.js';
import { clearMembers } from './memberCache.js';

const MAX_ROOMS_PER_SOCKET = 50;
let io = null;

async function isActiveMember(groupId, userId) {
  const { rows } = await pool.query(
    "SELECT 1 FROM group_members WHERE group_id = $1 AND user_id = $2 AND status = 'active'",
    [groupId, userId]
  );
  return rows.length > 0;
}

// Attaches Socket.io to the HTTP server.
// Sockets carry only small "something changed" signals, never data. Each browser then loads its own
// data through the normal API, so permissions and personal balances stay correct.
export function attachRealtime(httpServer, { isMember = isActiveMember } = {}) {
  io = new Server(httpServer, {
    serveClient: false,
    cors: { origin: allowedOrigins },
    maxHttpBufferSize: 10_000,
  });

  // Same JWT as the REST API.
  io.use((socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      socket.data.userId = Number(jwt.verify(token, process.env.JWT_SECRET).userId);
      next();
    } catch {
      next(new Error('Login required'));
    }
  });

  io.on('connection', (socket) => {
    const { userId } = socket.data;
    socket.join(`user:${userId}`);

    // Join the live room of a group. Only active members are allowed in.
    socket.on('group:join', async (groupId, ack) => {
      const reply = typeof ack === 'function' ? ack : () => { };
      const id = Number(groupId);
      if (!Number.isInteger(id) || id <= 0) return reply({ ok: false });
      if (socket.rooms.size > MAX_ROOMS_PER_SOCKET) return reply({ ok: false });
      try {
        if (!(await isMember(id, userId))) return reply({ ok: false });
        await socket.join(`group:${id}`);
        reply({ ok: true });
      } catch (err) {
        console.error('group:join failed', err.message);
        reply({ ok: false });
      }
    });

    socket.on('group:leave', (groupId) => {
      const id = Number(groupId);
      if (Number.isInteger(id)) socket.leave(`group:${id}`);
    });
  });

  return io;
}

// type is one of: 'expenses', 'settlements', 'members', 'recurring'.
// Does nothing when realtime is not running (for example in unit tests).
export function emitGroup(groupId, type, extra = {}) {
  // Money numbers may have changed, so the cached balances of this group must go. Runs even without sockets.
  clearNets(groupId);
  // Members or roles changed: the remembered "is a member" answers of this group are no longer safe.
  if (type === 'members' || type === 'deleted') clearMembers(groupId);
  io?.to(`group:${groupId}`).emit('group:event', { groupId: Number(groupId), type, ...extra });
}

// For one person across all their devices, for example "your group list changed".
export function emitUser(userId, type, extra = {}) {
  io?.to(`user:${userId}`).emit('user:event', { type, ...extra });
}

// Removes every socket of a user from a group room (used when a member is removed).
export function kickFromGroup(groupId, userId) {
  io?.in(`user:${userId}`).socketsLeave(`group:${groupId}`);
}

// Empties a group room after the group was deleted, so no socket stays subscribed to it.
export function dropGroupRoom(groupId) {
  io?.in(`group:${groupId}`).socketsLeave(`group:${groupId}`);
}

export function closeRealtime() {
  if (!io) return Promise.resolve();
  const server = io;
  io = null;
  return new Promise((resolve) => server.close(() => resolve()));
}