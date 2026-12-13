import pool from '../db/pool.js';

// Aggregates group spending in SQL so the frontend gets small, ready-to-draw data.
export async function getSummary(req, res) {
  try {
    const byCategory = await pool.query(
      `SELECT COALESCE(NULLIF(category, ''), 'Uncategorized') AS category,
              SUM(amount_paise)::bigint AS "totalPaise"
       FROM expenses
       WHERE group_id = $1 AND is_deleted = false
       GROUP BY 1 ORDER BY 2 DESC`,
      [req.groupId]
    );

    const byMonth = await pool.query(
      `SELECT to_char(expense_date, 'YYYY-MM') AS month,
              SUM(amount_paise)::bigint AS "totalPaise"
       FROM expenses
       WHERE group_id = $1 AND is_deleted = false
       GROUP BY 1 ORDER BY 1`,
      [req.groupId]
    );

    const byMember = await pool.query(
      `SELECT u.id AS "userId", u.name,
         COALESCE((SELECT SUM(p.paid_amount_paise) FROM expense_payers p
                   JOIN expenses e ON e.id = p.expense_id
                   WHERE e.group_id = $1 AND e.is_deleted = false AND p.user_id = u.id), 0)::bigint AS "paidPaise",
         COALESCE((SELECT SUM(s.owed_amount_paise) FROM expense_splits s
                   JOIN expenses e ON e.id = s.expense_id
                   WHERE e.group_id = $1 AND e.is_deleted = false AND s.user_id = u.id), 0)::bigint AS "owedPaise"
       FROM users u
       WHERE u.id IN (
         SELECT user_id FROM group_members WHERE group_id = $1
         UNION SELECT p.user_id FROM expense_payers p JOIN expenses e ON e.id = p.expense_id WHERE e.group_id = $1
         UNION SELECT s.user_id FROM expense_splits s JOIN expenses e ON e.id = s.expense_id WHERE e.group_id = $1
       )
       ORDER BY u.id`,
      [req.groupId]
    );

    const totalPaise = byMonth.rows.reduce((sum, r) => sum + Number(r.totalPaise), 0);
    const num = (rows, keys) => rows.map((r) => {
      const copy = { ...r };
      for (const k of keys) copy[k] = Number(copy[k]);
      return copy;
    });

    res.json({
      totalPaise,
      byCategory: num(byCategory.rows, ['totalPaise']),
      byMonth: num(byMonth.rows, ['totalPaise']),
      byMember: num(byMember.rows, ['paidPaise', 'owedPaise']),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
}