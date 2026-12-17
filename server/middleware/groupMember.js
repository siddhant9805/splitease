import pool from '../db/pool.js';
import { getCachedRole, memberGeneration, rememberRole } from '../utils/memberCache.js';

// Runs after requireAuth. Checks that the logged-in user is an active member of the group in :id,
// and attaches req.groupId and req.role ('admin' | 'member') for the controllers.
// A "yes" is remembered for a few seconds (see memberCache.js); changes to members clear it at once.
export default async function requireMember(req, res, next) {
  const groupId = Number(req.params.id);
  if (!Number.isInteger(groupId) || groupId <= 0) {
    return res.status(400).json({ error: 'Invalid group id' });
  }
  const cachedRole = getCachedRole(groupId, req.userId);
  if (cachedRole) {
    req.groupId = groupId;
    req.role = cachedRole;
    return next();
  }
  try {
    const startedGeneration = memberGeneration(groupId);
    const { rows } = await pool.query(
      `SELECT role FROM group_members
       WHERE group_id = $1 AND user_id = $2 AND status = 'active'`,
      [groupId, req.userId]
    );
    if (!rows[0]) return res.status(403).json({ error: 'You are not a member of this group' });
    rememberRole(groupId, req.userId, rows[0].role, startedGeneration);
    req.groupId = groupId;
    req.role = rows[0].role;
    next();
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
}