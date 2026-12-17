// Remembers for a few seconds that a user is an active member of a group (and with which role).
// Every request to a group route asks this first, and each question costs a database round trip.
// Only "yes" answers are kept. Anything that changes membership or roles calls clearMembers (through
// emitGroup with type 'members'), so a removed member loses access immediately, not after the timeout.
const TTL_MS = 10_000;
const MAX_GROUPS = 1000;

const groups = new Map(); // groupId -> Map(userId -> { role, at })
const generation = new Map(); // groupId -> number, bumped on every clear

export function getCachedRole(groupId, userId) {
  if (process.env.NO_PERF === '1') return null;
  const entry = groups.get(Number(groupId))?.get(Number(userId));
  if (!entry) return null;
  if (Date.now() - entry.at >= TTL_MS) return null;
  return entry.role;
}

// Call before the database query and pass the result to rememberRole, so an answer that was read
// before a membership change is never stored.
export function memberGeneration(groupId) {
  return generation.get(Number(groupId)) || 0;
}

export function rememberRole(groupId, userId, role, startedGeneration) {
  const g = Number(groupId);
  if (memberGeneration(g) !== startedGeneration) return;
  if (!groups.has(g)) {
    if (groups.size >= MAX_GROUPS) groups.delete(groups.keys().next().value);
    groups.set(g, new Map());
  }
  groups.get(g).set(Number(userId), { role, at: Date.now() });
}

export function clearMembers(groupId) {
  const g = Number(groupId);
  generation.set(g, (generation.get(g) || 0) + 1);
  groups.delete(g);
}