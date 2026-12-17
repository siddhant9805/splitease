import { z } from 'zod';
import pool from '../db/pool.js';
import { logActivity } from '../utils/activity.js';
import { emitGroup } from '../utils/realtime.js';

const createSchema = z.object({
  toUserId: z.number().int().positive(),
  amountPaise: z.number().int().positive(),
  method: z.enum(['cash', 'upi', 'bank']).default('cash'),
  note: z.string().max(200).optional(),
});

const SELECT_SETTLEMENT = `
  SELECT st.id, st.from_user AS "fromUser", fu.name AS "fromName",
         st.to_user AS "toUser", tu.name AS "toName",
         st.amount_paise AS "amountPaise", st.method, st.status, st.note,
         st.created_at AS "createdAt", st.confirmed_at AS "confirmedAt"
  FROM settlements st
  JOIN users fu ON fu.id = st.from_user
  JOIN users tu ON tu.id = st.to_user`;

export async function createSettlement(req, res) {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid input', details: parsed.error.issues });
  }
  const d = parsed.data;
  if (d.toUserId === req.userId) return res.status(400).json({ error: 'Cannot pay yourself' });
  const key = req.get('Idempotency-Key') || null;

  try {
    const m = await pool.query(
      `SELECT user_id FROM group_members
       WHERE group_id = $1 AND user_id = ANY($2::bigint[]) AND status = 'active'`,
      [req.groupId, [req.userId, d.toUserId]]
    );
    if (m.rows.length !== 2) {
      return res.status(400).json({ error: 'Both users must be active members of this group' });
    }

    // Only one pending payment per payer -> receiver pair.
    const existing = await pool.query(
      `SELECT id FROM settlements
       WHERE group_id = $1 AND from_user = $2 AND to_user = $3 AND status = 'pending'
       LIMIT 1`,
      [req.groupId, req.userId, d.toUserId]
    );
    if (existing.rows[0]) {
      // A retry with the same idempotency key just returns the original settlement.
      if (key) {
        const same = await pool.query(
          `${SELECT_SETTLEMENT} WHERE st.from_user = $1 AND st.idempotency_key = $2`,
          [req.userId, key]
        );
        if (same.rows[0]) return res.status(200).json({ settlement: same.rows[0], duplicate: true });
      }
      return res.status(409).json({
        error: 'You already have a pending payment to this person. Wait for it to be confirmed or rejected.',
      });
    }

    const ins = await pool.query(
      `INSERT INTO settlements (group_id, from_user, to_user, amount_paise, method, note, idempotency_key)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (from_user, idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING
       RETURNING id`,
      [req.groupId, req.userId, d.toUserId, d.amountPaise, d.method, d.note ?? null, key]
    );

    if (ins.rows[0]) {
      await logActivity(pool, {
        groupId: req.groupId, actorId: req.userId, action: 'settlement_created',
        details: { settlementId: ins.rows[0].id, toUserId: d.toUserId, amountPaise: d.amountPaise },
      });
      const { rows } = await pool.query(`${SELECT_SETTLEMENT} WHERE st.id = $1`, [ins.rows[0].id]);
      emitGroup(req.groupId, 'settlements');
      return res.status(201).json({ settlement: rows[0] });
    }

    // Same key arrived again: return the original settlement instead of creating a new one.
    const { rows } = await pool.query(
      `${SELECT_SETTLEMENT} WHERE st.from_user = $1 AND st.idempotency_key = $2`,
      [req.userId, key]
    );
    res.status(200).json({ settlement: rows[0], duplicate: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
}

export async function listSettlements(req, res) {
  try {
    const { rows } = await pool.query(
      `${SELECT_SETTLEMENT} WHERE st.group_id = $1 ORDER BY st.id DESC`,
      [req.groupId]
    );
    res.json({ settlements: rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
}

// Confirm and reject share the same logic; only the new status differs.
const resolveSettlement = (newStatus, action) => async (req, res) => {
  const sid = Number(req.params.sid);
  if (!Number.isInteger(sid)) return res.status(400).json({ error: 'Invalid settlement id' });
  try {
    // Check and update in one query: a second click matches no row.
    const { rows } = await pool.query(
      `UPDATE settlements
       SET status = $1::text,
           confirmed_at = CASE WHEN $1::text = 'confirmed' THEN now() ELSE NULL END
       WHERE id = $2 AND group_id = $3 AND to_user = $4 AND status = 'pending'
       RETURNING id, amount_paise AS "amountPaise", from_user AS "fromUser"`,
      [newStatus, sid, req.groupId, req.userId]
    );

    if (!rows[0]) {
      const cur = await pool.query(
        'SELECT to_user, status FROM settlements WHERE id = $1 AND group_id = $2',
        [sid, req.groupId]
      );
      if (!cur.rows[0]) return res.status(404).json({ error: 'Settlement not found' });
      if (cur.rows[0].to_user !== req.userId) {
        return res.status(403).json({ error: 'Only the receiver can do this' });
      }
      return res.status(409).json({ error: `Already ${cur.rows[0].status}` });
    }

    await logActivity(pool, {
      groupId: req.groupId, actorId: req.userId, action,
      details: { settlementId: sid, fromUserId: rows[0].fromUser, amountPaise: rows[0].amountPaise },
    });
    emitGroup(req.groupId, 'settlements');
    const out = await pool.query(`${SELECT_SETTLEMENT} WHERE st.id = $1`, [sid]);
    res.json({ settlement: out.rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
};
// Only the payer can cancel, and only while the settlement is still pending.
export async function cancelSettlement(req, res) {
  const sid = Number(req.params.sid);
  if (!Number.isInteger(sid)) return res.status(400).json({ error: 'Invalid settlement id' });
  try {
    const { rows } = await pool.query(
      `UPDATE settlements SET status = 'cancelled'
       WHERE id = $1 AND group_id = $2 AND from_user = $3 AND status = 'pending'
       RETURNING id, amount_paise AS "amountPaise", to_user AS "toUser"`,
      [sid, req.groupId, req.userId]
    );

    if (!rows[0]) {
      const cur = await pool.query(
        'SELECT from_user, status FROM settlements WHERE id = $1 AND group_id = $2',
        [sid, req.groupId]
      );
      if (!cur.rows[0]) return res.status(404).json({ error: 'Settlement not found' });
      if (cur.rows[0].from_user !== req.userId) {
        return res.status(403).json({ error: 'Only the payer can cancel this payment' });
      }
      return res.status(409).json({ error: `Already ${cur.rows[0].status}` });
    }

    await logActivity(pool, {
      groupId: req.groupId, actorId: req.userId, action: 'settlement_cancelled',
      details: { settlementId: sid, toUserId: rows[0].toUser, amountPaise: rows[0].amountPaise },
    });
    emitGroup(req.groupId, 'settlements');
    const out = await pool.query(`${SELECT_SETTLEMENT} WHERE st.id = $1`, [sid]);
    res.json({ settlement: out.rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
}

export const confirmSettlement = resolveSettlement('confirmed', 'settlement_confirmed');
export const rejectSettlement = resolveSettlement('rejected', 'settlement_rejected');