import { z } from 'zod';
import pool from '../db/pool.js';
import { logActivity } from '../utils/activity.js';
import { emitGroup } from '../utils/realtime.js';

const commentSchema = z.object({ body: z.string().trim().min(1).max(500) });
const disputeSchema = z.object({ reason: z.string().trim().max(300).optional() });

function parseId(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

// Finds a live (not deleted) expense of this group. Returns null if there is none.
async function findExpense(groupId, expenseId) {
  const { rows } = await pool.query(
    `SELECT id, title, created_by, disputed_by
     FROM expenses
     WHERE id = $1 AND group_id = $2 AND is_deleted = false`,
    [expenseId, groupId]
  );
  return rows[0] ?? null;
}

export async function listComments(req, res) {
  const expenseId = parseId(req.params.expenseId);
  if (!expenseId) return res.status(400).json({ error: 'Invalid expense id' });
  try {
    if (!(await findExpense(req.groupId, expenseId))) {
      return res.status(404).json({ error: 'Expense not found' });
    }
    const { rows } = await pool.query(
      `SELECT c.id, c.user_id AS "userId", u.name, c.body, c.created_at AS "createdAt"
       FROM expense_comments c
       JOIN users u ON u.id = c.user_id
       WHERE c.expense_id = $1 AND c.is_deleted = false
       ORDER BY c.created_at, c.id`,
      [expenseId]
    );
    res.json({ comments: rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
}

export async function addComment(req, res) {
  const expenseId = parseId(req.params.expenseId);
  if (!expenseId) return res.status(400).json({ error: 'Invalid expense id' });
  const parsed = commentSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Comment must be 1 to 500 characters' });

  try {
    const expense = await findExpense(req.groupId, expenseId);
    if (!expense) return res.status(404).json({ error: 'Expense not found' });

    const { rows } = await pool.query(
      `WITH ins AS (
         INSERT INTO expense_comments (expense_id, user_id, body)
         VALUES ($1, $2, $3)
         RETURNING id, user_id, body, created_at
       )
       SELECT ins.id, ins.user_id AS "userId", u.name, ins.body, ins.created_at AS "createdAt"
       FROM ins JOIN users u ON u.id = ins.user_id`,
      [expenseId, req.userId, parsed.data.body]
    );
    await logActivity(pool, {
      groupId: req.groupId,
      actorId: req.userId,
      action: 'comment_added',
      details: { expenseId, title: expense.title, commentId: rows[0].id },
    });
        emitGroup(req.groupId, 'expenses', { expenseId });
    res.status(201).json({ comment: rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
}

export async function deleteComment(req, res) {
  const expenseId = parseId(req.params.expenseId);
  const commentId = parseId(req.params.commentId);
  if (!expenseId || !commentId) return res.status(400).json({ error: 'Invalid id' });

  try {
    const expense = await findExpense(req.groupId, expenseId);
    if (!expense) return res.status(404).json({ error: 'Expense not found' });

    const found = await pool.query(
      `SELECT user_id FROM expense_comments
       WHERE id = $1 AND expense_id = $2 AND is_deleted = false`,
      [commentId, expenseId]
    );
    if (!found.rows[0]) return res.status(404).json({ error: 'Comment not found' });
    if (found.rows[0].user_id !== req.userId && req.role !== 'admin') {
      return res.status(403).json({ error: 'Only the author or an admin can delete this comment' });
    }

    await pool.query('UPDATE expense_comments SET is_deleted = true WHERE id = $1', [commentId]);
    await logActivity(pool, {
      groupId: req.groupId,
      actorId: req.userId,
      action: 'comment_deleted',
      details: { expenseId, title: expense.title, commentId },
    });
        emitGroup(req.groupId, 'expenses', { expenseId });
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
}

// Any member can flag an expense. The update is conditional (disputed_by IS NULL),
// so two people flagging at the same moment cannot overwrite each other.
export async function raiseDispute(req, res) {
  const expenseId = parseId(req.params.expenseId);
  if (!expenseId) return res.status(400).json({ error: 'Invalid expense id' });
  const parsed = disputeSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: 'Reason can be at most 300 characters' });
  const reason = parsed.data.reason || null;

  try {
    const { rows } = await pool.query(
      `UPDATE expenses
       SET disputed_by = $1, disputed_reason = $2, disputed_at = now()
       WHERE id = $3 AND group_id = $4 AND is_deleted = false AND disputed_by IS NULL
       RETURNING title`,
      [req.userId, reason, expenseId, req.groupId]
    );
    if (!rows[0]) {
      const expense = await findExpense(req.groupId, expenseId);
      if (!expense) return res.status(404).json({ error: 'Expense not found' });
      return res.status(409).json({ error: 'This expense is already disputed' });
    }
    await logActivity(pool, {
      groupId: req.groupId,
      actorId: req.userId,
      action: 'expense_disputed',
      details: { expenseId, title: rows[0].title, reason },
    });
        emitGroup(req.groupId, 'expenses', { expenseId });
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
}

// Allowed for: the person who flagged it, the person who created the expense, or an admin.
export async function resolveDispute(req, res) {
  const expenseId = parseId(req.params.expenseId);
  if (!expenseId) return res.status(400).json({ error: 'Invalid expense id' });

  try {
    const { rows } = await pool.query(
      `UPDATE expenses
       SET disputed_by = NULL, disputed_reason = NULL, disputed_at = NULL
       WHERE id = $1 AND group_id = $2 AND is_deleted = false AND disputed_by IS NOT NULL
         AND (disputed_by = $3 OR created_by = $3 OR $4)
       RETURNING title`,
      [expenseId, req.groupId, req.userId, req.role === 'admin']
    );
    if (!rows[0]) {
      const expense = await findExpense(req.groupId, expenseId);
      if (!expense) return res.status(404).json({ error: 'Expense not found' });
      if (!expense.disputed_by) return res.status(409).json({ error: 'This expense is not disputed' });
      return res.status(403).json({ error: 'Only the person who raised it, the expense creator or an admin can resolve this' });
    }
    await logActivity(pool, {
      groupId: req.groupId,
      actorId: req.userId,
      action: 'dispute_resolved',
      details: { expenseId, title: rows[0].title },
    });
        emitGroup(req.groupId, 'expenses', { expenseId });
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
}