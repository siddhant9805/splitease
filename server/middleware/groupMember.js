import pool from '../db/pool.js';

export default async function requireMember(req, res, next) {
  const groupId = Number(req.params.id);
  if (!Number.isInteger(groupId)) {
    return res.status(400).json({ error: 'Invalid group id' });
  }
  try {
    const { rows } = await pool.query(
      `SELECT role FROM group_members
       WHERE group_id = $1 AND user_id = $2 AND status = 'active'`,
      [groupId, req.userId]
    );
    if (!rows[0]) return res.status(403).json({ error: 'Not a member of this group' });
    req.groupId = groupId;
    req.role = rows[0].role;
    next();
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
}