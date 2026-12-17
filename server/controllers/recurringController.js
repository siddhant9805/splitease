import { z } from 'zod';
import pool from '../db/pool.js';
import { logActivity } from '../utils/activity.js';
import { isValidDate, firstOnOrAfter } from '../utils/recurrence.js';
import { emitGroup } from '../utils/realtime.js';

const MAX_ACTIVE_PER_GROUP = 20;
const id = z.number().int().positive();

const createSchema = z.object({
  title: z.string().trim().min(1).max(100),
  amountPaise: id,
  category: z.string().max(30).optional(),
  notes: z.string().max(300).optional(),
  paidBy: id,
  participants: z.array(id).min(1).max(50),
  frequency: z.enum(['weekly', 'monthly']),
  startDate: z.string().refine(isValidDate, 'Invalid date'),
});
const patchSchema = z.object({ isActive: z.boolean() });

const SELECT = `
  SELECT r.id, r.title, r.amount_paise AS "amountPaise", r.category, r.notes,
         r.paid_by AS "paidBy", pu.name AS "paidByName", r.participants, r.frequency,
         r.next_run_date::text AS "nextRunDate", r.is_active AS "isActive",
         r.created_by AS "createdBy", r.last_run_at AS "lastRunAt"
  FROM recurring_expenses r
  JOIN users pu ON pu.id = r.paid_by`;

// pg returns bigint[] as strings, the API always returns numbers.
const shape = (row) => ({ ...row, participants: row.participants.map(Number) });

async function allActiveMembers(groupId, userIds) {
  const { rows } = await pool.query(
    `SELECT user_id FROM group_members
     WHERE group_id = $1 AND status = 'active' AND user_id = ANY($2::bigint[])`,
    [groupId, userIds]
  );
  return rows.length === userIds.length;
}

export async function createRecurring(req, res) {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid input' });
  const d = parsed.data;
  const participants = [...new Set(d.participants)];

  try {
    if (!(await allActiveMembers(req.groupId, [...new Set([d.paidBy, ...participants])]))) {
      return res.status(400).json({ error: 'Payer and participants must be active members of this group' });
    }
    const today = (await pool.query('SELECT CURRENT_DATE::text AS today')).rows[0].today;
    if (d.startDate < today) return res.status(400).json({ error: 'Start date cannot be in the past' });

    const count = await pool.query(
      'SELECT COUNT(*)::int AS n FROM recurring_expenses WHERE group_id = $1 AND is_active = true',
      [req.groupId]
    );
    if (count.rows[0].n >= MAX_ACTIVE_PER_GROUP) {
      return res.status(409).json({ error: `A group can have at most ${MAX_ACTIVE_PER_GROUP} active recurring expenses` });
    }

    const anchorDay = Number(d.startDate.slice(8, 10));
    const ins = await pool.query(
      `INSERT INTO recurring_expenses
         (group_id, title, amount_paise, category, notes, paid_by, participants,
          frequency, anchor_day, next_run_date, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7::bigint[], $8, $9, $10, $11)
       RETURNING id`,
      [req.groupId, d.title, d.amountPaise, d.category ?? null, d.notes ?? null, d.paidBy,
        participants, d.frequency, anchorDay, d.startDate, req.userId]
    );
    await logActivity(pool, {
      groupId: req.groupId,
      actorId: req.userId,
      action: 'recurring_created',
      details: { recurringId: ins.rows[0].id, title: d.title, amountPaise: d.amountPaise, frequency: d.frequency },
    });
    const { rows } = await pool.query(`${SELECT} WHERE r.id = $1`, [ins.rows[0].id]);
    emitGroup(req.groupId, 'recurring');
    res.status(201).json({ recurring: shape(rows[0]) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
}

export async function listRecurring(req, res) {
  try {
    const { rows } = await pool.query(
      `${SELECT} WHERE r.group_id = $1 ORDER BY r.is_active DESC, r.next_run_date, r.id`,
      [req.groupId]
    );
    res.json({ recurring: rows.map(shape) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
}

// Pause or resume. Only the creator or an admin. When resuming, missed runs are skipped.
export async function setRecurringActive(req, res) {
  const recurringId = Number(req.params.rid);
  if (!Number.isInteger(recurringId) || recurringId <= 0) return res.status(400).json({ error: 'Invalid id' });
  const parsed = patchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'isActive must be true or false' });
  const { isActive } = parsed.data;

  try {
    const found = await pool.query(
      `SELECT title, created_by, frequency, anchor_day, next_run_date::text AS next_run_date, is_active
       FROM recurring_expenses WHERE id = $1 AND group_id = $2`,
      [recurringId, req.groupId]
    );
    const r = found.rows[0];
    if (!r) return res.status(404).json({ error: 'Recurring expense not found' });
    if (r.created_by !== req.userId && req.role !== 'admin') {
      return res.status(403).json({ error: 'Only the creator or an admin can change this' });
    }
    if (r.is_active === isActive) return res.json({ ok: true, isActive });

    if (isActive) {
      const count = await pool.query(
        'SELECT COUNT(*)::int AS n FROM recurring_expenses WHERE group_id = $1 AND is_active = true',
        [req.groupId]
      );
      if (count.rows[0].n >= MAX_ACTIVE_PER_GROUP) {
        return res.status(409).json({ error: `A group can have at most ${MAX_ACTIVE_PER_GROUP} active recurring expenses` });
      }
    }

    let nextDate = r.next_run_date;
    if (isActive) {
      const today = (await pool.query('SELECT CURRENT_DATE::text AS today')).rows[0].today;
      nextDate = firstOnOrAfter(r.next_run_date, today, r.frequency, r.anchor_day);
    }
    await pool.query(
      'UPDATE recurring_expenses SET is_active = $1, next_run_date = $2 WHERE id = $3',
      [isActive, nextDate, recurringId]
    );
    await logActivity(pool, {
      groupId: req.groupId,
      actorId: req.userId,
      action: isActive ? 'recurring_resumed' : 'recurring_paused',
      details: { recurringId, title: r.title },
    });
    emitGroup(req.groupId, 'recurring');
    res.json({ ok: true, isActive, nextRunDate: nextDate });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
}

// Deleting a template never deletes expenses it already created (the link is set to NULL).
export async function deleteRecurring(req, res) {
  const recurringId = Number(req.params.rid);
  if (!Number.isInteger(recurringId) || recurringId <= 0) return res.status(400).json({ error: 'Invalid id' });
  try {
    const found = await pool.query(
      'SELECT title, created_by FROM recurring_expenses WHERE id = $1 AND group_id = $2',
      [recurringId, req.groupId]
    );
    const r = found.rows[0];
    if (!r) return res.status(404).json({ error: 'Recurring expense not found' });
    if (r.created_by !== req.userId && req.role !== 'admin') {
      return res.status(403).json({ error: 'Only the creator or an admin can delete this' });
    }
    await pool.query('DELETE FROM recurring_expenses WHERE id = $1', [recurringId]);
    await logActivity(pool, {
      groupId: req.groupId,
      actorId: req.userId,
      action: 'recurring_deleted',
      details: { recurringId, title: r.title },
    });
    emitGroup(req.groupId, 'recurring');
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
}