import pool from '../db/pool.js';

export async function getActivity(req, res) {
  const limit = Math.min(Number(req.query.limit) || 50, 100);
  try {
    const { rows } = await pool.query(
      `SELECT a.id, a.action, a.details, a.created_at AS "createdAt",
              a.actor_id AS "actorId", u.name AS "actorName"
       FROM activity_log a JOIN users u ON u.id = a.actor_id
       WHERE a.group_id = $1
       ORDER BY a.id DESC LIMIT $2`,
      [req.groupId, limit]
    );
    res.json({ activity: rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
}