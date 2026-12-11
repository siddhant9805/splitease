import { z } from 'zod';
import pool from '../db/pool.js';
import { equalSplit, weightedSplit, sumOf } from '../utils/splitCalculator.js';
import { logActivity } from '../utils/activity.js';

const id = z.number().int().positive();

const baseSchema = z.object({
  title: z.string().min(1).max(100),
  amountPaise: id,
  splitType: z.enum(['equal', 'exact', 'percentage', 'shares']),
  category: z.string().max(30).optional(),
  notes: z.string().max(300).optional(),
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  payers: z.array(z.object({ userId: id, paidPaise: id })).min(1),
  participants: z.array(id).min(1).optional(),
  splits: z.array(z.object({ userId: id, owedPaise: z.number().int().min(0) })).min(1).optional(),
  percentages: z.array(z.object({ userId: id, basisPoints: z.number().int().min(0).max(10000) })).min(1).optional(),
  shares: z.array(z.object({ userId: id, shares: id })).min(1).optional(),
});
const addSchema = baseSchema;
const editSchema = baseSchema.extend({ version: id });

const hasDuplicates = (arr) => new Set(arr).size !== arr.length;

// Splits banata hai aur saare rules check karta hai. Galti ho toh { error } deta hai.
function buildSplits(d) {
  let splits;
  if (d.splitType === 'equal') {
    if (!d.participants) return { error: 'participants required for equal split' };
    if (hasDuplicates(d.participants)) return { error: 'Duplicate participants' };
    splits = equalSplit(d.amountPaise, d.participants);
  } else if (d.splitType === 'exact') {
    if (!d.splits) return { error: 'splits required for exact split' };
    splits = d.splits;
  } else if (d.splitType === 'percentage') {
    if (!d.percentages) return { error: 'percentages required for percentage split' };
    if (hasDuplicates(d.percentages.map((p) => p.userId))) return { error: 'Duplicate users in percentages' };
    if (sumOf(d.percentages.map((p) => p.basisPoints)) !== 10000) {
      return { error: 'Percentages must add up to 100' };
    }
    splits = weightedSplit(d.amountPaise, d.percentages.map((p) => ({ userId: p.userId, weight: p.basisPoints })))
      .map((s) => ({ ...s, percentage: d.percentages.find((p) => p.userId === s.userId).basisPoints / 100 }));
  } else {
    if (!d.shares) return { error: 'shares required for shares split' };
    if (hasDuplicates(d.shares.map((s) => s.userId))) return { error: 'Duplicate users in shares' };
    splits = weightedSplit(d.amountPaise, d.shares.map((s) => ({ userId: s.userId, weight: s.shares })))
      .map((s) => ({ ...s, shares: d.shares.find((x) => x.userId === s.userId).shares }));
  }

  if (hasDuplicates(d.payers.map((p) => p.userId)) || hasDuplicates(splits.map((s) => s.userId))) {
    return { error: 'Same user listed twice' };
  }
  if (sumOf(d.payers.map((p) => p.paidPaise)) !== d.amountPaise) {
    return { error: 'Payers total must equal amount' };
  }
  if (sumOf(splits.map((s) => s.owedPaise)) !== d.amountPaise) {
    return { error: 'Splits total must equal amount' };
  }
  const userIds = [...new Set([...d.payers.map((p) => p.userId), ...splits.map((s) => s.userId)])];
  return { splits, userIds };
}

async function allActiveMembers(client, groupId, userIds) {
  const { rows } = await client.query(
    `SELECT user_id FROM group_members
     WHERE group_id = $1 AND user_id = ANY($2::bigint[]) AND status = 'active'`,
    [groupId, userIds]
  );
  return rows.length === userIds.length;
}

async function insertChildren(client, expenseId, payers, splits) {
  for (const p of payers) {
    await client.query(
      'INSERT INTO expense_payers (expense_id, user_id, paid_amount_paise) VALUES ($1, $2, $3)',
      [expenseId, p.userId, p.paidPaise]
    );
  }
  for (const s of splits) {
    await client.query(
      `INSERT INTO expense_splits (expense_id, user_id, owed_amount_paise, percentage, shares)
       VALUES ($1, $2, $3, $4, $5)`,
      [expenseId, s.userId, s.owedPaise, s.percentage ?? null, s.shares ?? null]
    );
  }
}

// expenses + payers + splits ek saath laata hai
async function fetchExpenses(groupId, expenseId = null) {
  const { rows } = await pool.query(
    `SELECT e.id, e.title, e.amount_paise AS "amountPaise", e.split_type AS "splitType",
            e.category, e.notes, e.expense_date::text AS "expenseDate", e.version,
            e.created_by AS "createdBy", e.created_at AS "createdAt",
       COALESCE((SELECT json_agg(json_build_object('userId', p.user_id, 'paidPaise', p.paid_amount_paise))
                 FROM expense_payers p WHERE p.expense_id = e.id), '[]') AS payers,
       COALESCE((SELECT json_agg(json_build_object('userId', s.user_id, 'owedPaise', s.owed_amount_paise,
                                                   'percentage', s.percentage, 'shares', s.shares))
                 FROM expense_splits s WHERE s.expense_id = e.id), '[]') AS splits
     FROM expenses e
     WHERE e.group_id = $1 AND e.is_deleted = false AND ($2::bigint IS NULL OR e.id = $2)
     ORDER BY e.expense_date DESC, e.id DESC`,
    [groupId, expenseId]
  );
  return rows;
}

export async function addExpense(req, res) {
  const parsed = addSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid input', details: parsed.error.issues });
  }
  const d = parsed.data;
  const built = buildSplits(d);
  if (built.error) return res.status(400).json({ error: built.error });

  const client = await pool.connect();
  try {
    if (!(await allActiveMembers(client, req.groupId, built.userIds))) {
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
    await insertChildren(client, rows[0].id, d.payers, built.splits);
    await logActivity(client, { groupId: req.groupId, actorId: req.userId, action: 'expense_added', details: { expenseId: rows[0].id, title: d.title, amountPaise: d.amountPaise } });
    await client.query('COMMIT');

    const [expense] = await fetchExpenses(req.groupId, rows[0].id);
    res.status(201).json({ expense });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  } finally {
    client.release();
  }
}

export async function updateExpense(req, res) {
  const expenseId = Number(req.params.expenseId);
  if (!Number.isInteger(expenseId)) return res.status(400).json({ error: 'Invalid expense id' });
  const parsed = editSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid input', details: parsed.error.issues });
  }
  const d = parsed.data;
  const built = buildSplits(d);
  if (built.error) return res.status(400).json({ error: built.error });

  const client = await pool.connect();
  try {
    if (!(await allActiveMembers(client, req.groupId, built.userIds))) {
      return res.status(400).json({ error: 'All users must be active members of this group' });
    }
    await client.query('BEGIN');

    // FOR UPDATE: jab tak hum edit kar rahe hain, koi aur isi row ko nahi chhed sakta
    const cur = await client.query(
      `SELECT created_by, version FROM expenses
       WHERE id = $1 AND group_id = $2 AND is_deleted = false FOR UPDATE`,
      [expenseId, req.groupId]
    );
    if (!cur.rows[0]) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Expense not found' });
    }
    if (cur.rows[0].created_by !== req.userId && req.role !== 'admin') {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'Only creator or admin can edit' });
    }
    if (cur.rows[0].version !== d.version) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Expense was changed by someone else. Reload and try again.' });
    }

    await client.query(
      `UPDATE expenses SET title = $1, amount_paise = $2, category = $3,
         expense_date = COALESCE($4::date, expense_date), notes = $5, split_type = $6,
         version = version + 1, updated_at = now()
       WHERE id = $7`,
      [d.title, d.amountPaise, d.category ?? null, d.expenseDate ?? null,
       d.notes ?? null, d.splitType, expenseId]
    );
    await client.query('DELETE FROM expense_payers WHERE expense_id = $1', [expenseId]);
    await client.query('DELETE FROM expense_splits WHERE expense_id = $1', [expenseId]);
    await insertChildren(client, expenseId, d.payers, built.splits);
    await logActivity(client, { groupId: req.groupId, actorId: req.userId, action: 'expense_updated', details: { expenseId, title: d.title, amountPaise: d.amountPaise } });
    await client.query('COMMIT');

    const [expense] = await fetchExpenses(req.groupId, expenseId);
    res.json({ expense });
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
      'SELECT created_by, title FROM expenses WHERE id = $1 AND group_id = $2 AND is_deleted = false',
      [expenseId, req.groupId]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Expense not found' });
    if (rows[0].created_by !== req.userId && req.role !== 'admin') {
      return res.status(403).json({ error: 'Only creator or admin can delete' });
    }
    await pool.query('UPDATE expenses SET is_deleted = true, updated_at = now() WHERE id = $1', [expenseId]);
    await logActivity(pool, { groupId: req.groupId, actorId: req.userId, action: 'expense_deleted', details: { expenseId, title: rows[0].title } });
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
}