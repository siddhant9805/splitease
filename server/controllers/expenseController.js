import { z } from 'zod';
import pool from '../db/pool.js';
import { equalSplit, weightedSplit, itemizedSplit, sumOf } from '../utils/splitCalculator.js';
import { logActivity } from '../utils/activity.js';
import { emitGroup } from '../utils/realtime.js';

const id = z.number().int().positive();

const baseSchema = z.object({
  title: z.string().min(1).max(100),
  amountPaise: id,
  splitType: z.enum(['equal', 'exact', 'percentage', 'shares', 'items']),
  category: z.string().max(30).optional(),
  notes: z.string().max(300).optional(),
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  payers: z.array(z.object({ userId: id, paidPaise: id })).min(1),
  participants: z.array(id).min(1).optional(),
  splits: z.array(z.object({ userId: id, owedPaise: z.number().int().min(0) })).min(1).optional(),
  percentages: z.array(z.object({ userId: id, basisPoints: z.number().int().min(0).max(10000) })).min(1).optional(),
  shares: z.array(z.object({ userId: id, shares: id })).min(1).optional(),
  items: z.array(z.object({
    name: z.string().min(1).max(60),
    pricePaise: id,
    userIds: z.array(id).min(1),
  })).min(1).optional(),
  extraPaise: z.number().int().min(0).optional(),
});
const addSchema = baseSchema;
const editSchema = baseSchema.extend({ version: id });

const hasDuplicates = (arr) => new Set(arr).size !== arr.length;

// Builds the splits and checks every rule. Returns { error } on a problem.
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
  } else if (d.splitType === 'shares') {
    if (!d.shares) return { error: 'shares required for shares split' };
    if (hasDuplicates(d.shares.map((s) => s.userId))) return { error: 'Duplicate users in shares' };
    splits = weightedSplit(d.amountPaise, d.shares.map((s) => ({ userId: s.userId, weight: s.shares })))
      .map((s) => ({ ...s, shares: d.shares.find((x) => x.userId === s.userId).shares }));
  } else {
    if (!d.items) return { error: 'items required for items split' };
    if (d.items.some((it) => hasDuplicates(it.userIds))) return { error: 'Duplicate users in an item' };
    const extra = d.extraPaise ?? 0;
    if (sumOf(d.items.map((it) => it.pricePaise)) + extra !== d.amountPaise) {
      return { error: 'Items plus extra must equal amount' };
    }
    splits = itemizedSplit(d.items, extra);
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

async function insertChildren(client, expenseId, d, splits) {
  for (const p of d.payers) {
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
  if (d.splitType === 'items') {
    for (const item of d.items) {
      const { rows } = await client.query(
        'INSERT INTO expense_items (expense_id, name, price_paise) VALUES ($1, $2, $3) RETURNING id',
        [expenseId, item.name, item.pricePaise]
      );
      for (const userId of item.userIds) {
        await client.query(
          'INSERT INTO expense_item_assignments (item_id, user_id) VALUES ($1, $2)',
          [rows[0].id, userId]
        );
      }
    }
  }
}

// Builds the WHERE clause from optional filters. Every value is a query parameter.
export function buildFilter(groupId, query, expenseId = null) {
  const where = ['e.group_id = $1', 'e.is_deleted = false'];
  const params = [groupId];
  const add = (sql, value) => {
    params.push(value);
    where.push(sql.replace('?', `$${params.length}`));
  };

  if (expenseId !== null) add('e.id = ?', expenseId);
  if (query.q) add(`e.title ILIKE '%' || ? || '%'`, String(query.q).slice(0, 100));
  if (query.category) add('e.category = ?', String(query.category));
  if (/^\d{4}-\d{2}-\d{2}$/.test(query.from || '')) add('e.expense_date >= ?::date', query.from);
  if (/^\d{4}-\d{2}-\d{2}$/.test(query.to || '')) add('e.expense_date <= ?::date', query.to);
  if (/^\d+$/.test(query.minPaise || '')) add('e.amount_paise >= ?', Number(query.minPaise));
  if (/^\d+$/.test(query.maxPaise || '')) add('e.amount_paise <= ?', Number(query.maxPaise));
  if (/^\d+$/.test(query.paidBy || '')) {
    add('EXISTS (SELECT 1 FROM expense_payers fp WHERE fp.expense_id = e.id AND fp.user_id = ?)', Number(query.paidBy));
  }
  return { where: where.join(' AND '), params };
}

// expenses + payers + splits + items in one query
async function fetchExpenses(groupId, { expenseId = null, query = {}, limit = null, offset = 0 } = {}) {
  const { where, params } = buildFilter(groupId, query, expenseId);
  let paging = '';
  if (limit !== null) {
    params.push(limit, offset);
    paging = `LIMIT $${params.length - 1} OFFSET $${params.length}`;
  }
  const { rows } = await pool.query(
    `SELECT e.id, e.title, e.amount_paise AS "amountPaise", e.split_type AS "splitType",
            e.category, e.notes, e.expense_date::text AS "expenseDate", e.version,
            e.extra_paise AS "extraPaise",
            e.created_by AS "createdBy", e.created_at AS "createdAt",
            e.disputed_by AS "disputedBy", e.disputed_reason AS "disputedReason",
            e.disputed_at AS "disputedAt",
       COALESCE((SELECT json_agg(json_build_object('userId', p.user_id, 'paidPaise', p.paid_amount_paise))
                 FROM expense_payers p WHERE p.expense_id = e.id), '[]') AS payers,
       COALESCE((SELECT json_agg(json_build_object('userId', s.user_id, 'owedPaise', s.owed_amount_paise,
                                                   'percentage', s.percentage, 'shares', s.shares))
                 FROM expense_splits s WHERE s.expense_id = e.id), '[]') AS splits,
       COALESCE((SELECT json_agg(json_build_object(
                   'name', i.name, 'pricePaise', i.price_paise,
                   'userIds', (SELECT COALESCE(json_agg(a.user_id), '[]')
                               FROM expense_item_assignments a WHERE a.item_id = i.id))
                 ORDER BY i.id)
                 FROM expense_items i WHERE i.expense_id = e.id), '[]') AS items
     FROM expenses e
     WHERE ${where}
     ORDER BY e.expense_date DESC, e.id DESC
     ${paging}`,
    params
  );
  return rows;
}

async function countExpenses(groupId, query) {
  const { where, params } = buildFilter(groupId, query);
  const { rows } = await pool.query(`SELECT COUNT(*)::int AS total FROM expenses e WHERE ${where}`, params);
  return rows[0].total;
}

// Used by the CSV export: same filters, no paging.
export async function fetchAllForExport(groupId, query) {
  return fetchExpenses(groupId, { query });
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
         (group_id, title, amount_paise, category, expense_date, notes, split_type, extra_paise, created_by)
       VALUES ($1, $2, $3, $4, COALESCE($5::date, CURRENT_DATE), $6, $7, $8, $9)
       RETURNING id`,
      [req.groupId, d.title, d.amountPaise, d.category ?? null, d.expenseDate ?? null,
      d.notes ?? null, d.splitType, d.splitType === 'items' ? (d.extraPaise ?? 0) : 0, req.userId]
    );
    await insertChildren(client, rows[0].id, d, built.splits);
    await logActivity(client, { groupId: req.groupId, actorId: req.userId, action: 'expense_added', details: { expenseId: rows[0].id, title: d.title, amountPaise: d.amountPaise } });
    await client.query('COMMIT');

    const [expense] = await fetchExpenses(req.groupId, { expenseId: rows[0].id });
    emitGroup(req.groupId, 'expenses', { expenseId: expense.id });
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

    // FOR UPDATE: nobody else can change this row while we edit it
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
         extra_paise = $7, version = version + 1, updated_at = now()
       WHERE id = $8`,
      [d.title, d.amountPaise, d.category ?? null, d.expenseDate ?? null,
      d.notes ?? null, d.splitType, d.splitType === 'items' ? (d.extraPaise ?? 0) : 0, expenseId]
    );
    await client.query('DELETE FROM expense_payers WHERE expense_id = $1', [expenseId]);
    await client.query('DELETE FROM expense_splits WHERE expense_id = $1', [expenseId]);
    await client.query('DELETE FROM expense_items WHERE expense_id = $1', [expenseId]);
    await insertChildren(client, expenseId, d, built.splits);
    await logActivity(client, { groupId: req.groupId, actorId: req.userId, action: 'expense_updated', details: { expenseId, title: d.title, amountPaise: d.amountPaise } });
    await client.query('COMMIT');

    const [expense] = await fetchExpenses(req.groupId, { expenseId });
    emitGroup(req.groupId, 'expenses', { expenseId });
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
  const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
  const offset = Math.max(Number(req.query.offset) || 0, 0);
  try {
    const [expenses, total] = await Promise.all([
      fetchExpenses(req.groupId, { query: req.query, limit, offset }),
      countExpenses(req.groupId, req.query),
    ]);
    res.json({ expenses, total, limit, offset });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
}

export async function getExpense(req, res) {
  const expenseId = Number(req.params.expenseId);
  if (!Number.isInteger(expenseId)) return res.status(400).json({ error: 'Invalid expense id' });
  try {
    const [expense] = await fetchExpenses(req.groupId, { expenseId });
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
    emitGroup(req.groupId, 'expenses', { expenseId });
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
}