import { z } from 'zod';
import pool from '../db/pool.js';
import { equalSplit, sumOf } from '../utils/splitCalculator.js';

const id = z.number().int().positive();

const expenseSchema = z.object({
  title: z.string().min(1).max(100),
  amountPaise: z.number().int().positive(),
  splitType: z.enum(['equal', 'exact']),
  category: z.string().max(30).optional(),
  notes: z.string().max(300).optional(),
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  payers: z.array(z.object({ userId: id, paidPaise: id })).min(1),
  participants: z.array(id).min(1).optional(),
  splits: z.array(z.object({ userId: id, owedPaise: z.number().int().min(0) })).min(1).optional(),
});

const hasDuplicates = (arr) => new Set(arr).size !== arr.length;

// expenses + payers + splits ek saath laata hai
async function fetchExpenses(groupId, expenseId = null) {
  const { rows } = await pool.query(
    `SELECT e.id, e.title, e.amount_paise AS "amountPaise", e.split_type AS "splitType",
            e.category, e.notes, e.expense_date::text AS "expenseDate",
            e.created_by AS "createdBy", e.created_at AS "createdAt",
       COALESCE((SELECT json_agg(json_build_object('userId', p.user_id, 'paidPaise', p.paid_amount_paise))
                 FROM expense_payers p WHERE p.expense_id = e.id), '[]') AS payers,
       COALESCE((SELECT json_agg(json_build_object('userId', s.user_id, 'owedPaise', s.owed_amount_paise))
                 FROM expense_splits s WHERE s.expense_id = e.id), '[]') AS splits
     FROM expenses e
     WHERE e.group_id = $1 AND e.is_deleted = false AND ($2::bigint IS NULL OR e.id = $2)
     ORDER BY e.expense_date DESC, e.id DESC`,
    [groupId, expenseId]
  );
  return rows;
}

export async function addExpense(req, res) {
  const parsed = expenseSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid input', details: parsed.error.issues });
  }
  const d = parsed.data;

  // splits tayyar karo
  let splits;
  if (d.splitType === 'equal') {
    if (!d.participants) return res.status(400).json({ error: 'participants required for equal split' });
    if (hasDuplicates(d.participants)) return res.status(400).json({ error: 'Duplicate participants' });
    splits = equalSplit(d.amountPaise, d.participants);
  } else {
    if (!d.splits) return res.status(400).json({ error: 'splits required for exact split' });
    splits = d.splits;
  }

  // rules jo database nahi rok sakta
  if (hasDuplicates(d.payers.map((p) => p.userId)) || hasDuplicates(splits.map((s) => s.userId))) {
    return res.status(400).json({ error: 'Same user listed twice' });
  }
  if (sumOf(d.payers.map((p) => p.paidPaise)) !== d.amountPaise) {
    return res.status(400).json({ error: 'Payers total must equal amount' });
  }
  if (sumOf(splits.map((s) => s.owedPaise)) !== d.amountPaise) {
    return res.status(400).json({ error: 'Splits total must equal amount' });
  }

  const client = await pool.connect();
  try {
    // sab log is group ke active member hain?
    const userIds = [...new Set([...d.payers.map((p) => p.userId), ...splits.map((s) => s.userId)])];
    const check = await client.query(
      `SELECT user_id FROM group_members
       WHERE group_id = $1 AND user_id = ANY($2::bigint[]) AND status = 'active'`,
      [req.groupId, userIds]
    );
    if (check.rows.length !== userIds.length) {
      return res.status(400).json({ error: 'All users must be active members of this group' });
    }

    await client.query('BEGIN');
    const { rows } = await client.query(
      `INSERT INTO expenses
         (group_id, title, amount_paise, category, expense_date, notes, split_type, created_by)
       VALUES ($1, $2, $3, $4, COALESCE($5::date, CURRENT_DATE), $6, $7, $8)
       RETURNING id`,
      [req.groupId, d.title, d.amountPaise, d.category ?? null, d.expenseDate ?? null,
       d.notes ?? null, d.splitType, req.userId]
    );
    const expenseId = rows[0].id;
    for (const p of d.payers) {
      await client.query(
        'INSERT INTO expense_payers (expense_id, user_id, paid_amount_paise) VALUES ($1, $2, $3)',
        [expenseId, p.userId, p.paidPaise]
      );
    }
    for (const s of splits) {
      await client.query(
        'INSERT INTO expense_splits (expense_id, user_id, owed_amount_paise) VALUES ($1, $2, $3)',
        [expenseId, s.userId, s.owedPaise]
      );
    }
    await client.query('COMMIT');

    const [expense] = await fetchExpenses(req.groupId, expenseId);
    res.status(201).json({ expense });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  } finally {
    client.release();
  }
}

export async function listExpenses(req, res) {
  try {
    res.json({ expenses: await fetchExpenses(req.groupId) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
}

export async function getExpense(req, res) {
  const expenseId = Number(req.params.expenseId);
  if (!Number.isInteger(expenseId)) return res.status(400).json({ error: 'Invalid expense id' });
  try {
    const [expense] = await fetchExpenses(req.groupId, expenseId);
    if (!expense) return res.status(404).json({ error: 'Expense not found' });
    res.json({ expense });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
}

export async function deleteExpense(req, res) {
  const expenseId = Number(req.params.expenseId);
  if (!Number.isInteger(expenseId)) return res.status(400).json({ error: 'Invalid expense id' });
  try {
    const { rows } = await pool.query(
      'SELECT created_by FROM expenses WHERE id = $1 AND group_id = $2 AND is_deleted = false',
      [expenseId, req.groupId]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Expense not found' });
    if (rows[0].created_by !== req.userId && req.role !== 'admin') {
      return res.status(403).json({ error: 'Only creator or admin can delete' });
    }
    await pool.query('UPDATE expenses SET is_deleted = true, updated_at = now() WHERE id = $1', [expenseId]);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
}