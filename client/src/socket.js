import { io } from 'socket.io-client';
import { getToken } from './api.js';

// Vercel does not proxy WebSockets, so in production the browser connects straight to the API server.
// Set VITE_SOCKET_URL (for example https://splitease-ykgw.onrender.com) on Vercel. Without it, live updates
// are simply off and the app works as before.
const env = import.meta.env ?? {};
const SOCKET_URL = env.VITE_SOCKET_URL || (env.DEV ? 'http://localhost:5000' : '');

let socket = null;
const rooms = new Map(); // groupId -> number of components that listen to it

function ensureSocket() {
  if (socket || !SOCKET_URL || !getToken()) return socket;
  socket = io(SOCKET_URL, {
    // A function, so every reconnect uses the current token.
    auth: (cb) => cb({ token: getToken() }),
    transports: ['websocket'],
    reconnectionDelayMax: 10_000,
  });
  // When the server itself closes the connection, socket.io does not retry on its own. Do it here.
  const current = socket;
  current.on('disconnect', (reason) => {
    if (reason === 'io server disconnect') setTimeout(() => current === socket && current.connect(), 1000);
  });
  return socket;
}

// Listens to live events of one group. status is 'connecting' | 'live' | 'off'.
// After a lost connection comes back, onEvent gets { type: 'resync' } so the screen can reload everything.
// Returns a function that stops listening.
export function subscribeGroup(groupId, { onEvent, onStatus }) {
  const id = Number(groupId);
  const s = ensureSocket();
  if (!s) {
    onStatus?.('off');
    return () => {};
  }

  let joinedBefore = false;
  rooms.set(id, (rooms.get(id) || 0) + 1);

  const join = () => {
    s.emit('group:join', id, (res) => {
      onStatus?.(res?.ok ? 'live' : 'off');
      if (res?.ok && joinedBefore) onEvent({ groupId: id, type: 'resync' });
      if (res?.ok) joinedBefore = true;
    });
  };
  const handleEvent = (event) => {
    if (event.groupId === id) onEvent(event);
  };
  const handleDisconnect = () => onStatus?.('connecting');
  const handleError = () => onStatus?.('off');

  s.on('connect', join);
  s.on('disconnect', handleDisconnect);
  s.on('connect_error', handleError);
  s.on('group:event', handleEvent);
  if (s.connected) join();
  else onStatus?.('connecting');

  return () => {
    s.off('connect', join);
    s.off('disconnect', handleDisconnect);
    s.off('connect_error', handleError);
    s.off('group:event', handleEvent);
    const left = (rooms.get(id) || 1) - 1;
    if (left <= 0) {
      rooms.delete(id);
      s.emit('group:leave', id);
    } else {
      rooms.set(id, left);
    }
  };
}

// Events for the logged-in person, for example "your list of groups changed".
export function subscribeUser(onEvent) {
  const s = ensureSocket();
  if (!s) return () => {};
  s.on('user:event', onEvent);
  return () => s.off('user:event', onEvent);
}

// Call on logout so the next login opens a fresh connection with its own token.
export function closeSocket() {
  socket?.close();
  socket = null;
  rooms.clear();
}