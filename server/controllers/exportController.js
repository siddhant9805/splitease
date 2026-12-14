import pool from '../db/pool.js';
import { fetchAllForExport } from './expenseController.js';
import { toCsv } from '../utils/csv.js';

const rupees = (paise) => `${Math.floor(paise / 100)}.${String(paise % 100).padStart(2, '0')}`;

export async function exportCsv(req, res) {
  try {
    const expenses = await fetchAllForExport(req.groupId, req.query);
    const { rows: users } = await pool.query(
      `SELECT u.id, u.name FROM users u
       WHERE u.id IN (SELECT user_id FROM group_members WHERE group_id = $1)
          OR u.id IN (SELECT p.user_id FROM expense_payers p JOIN expenses e ON e.id = p.expense_id WHERE e.group_id = $1)`,
      [req.groupId]
    );
    const name = new Map(users.map((u) => [u.id, u.name]));

    const header = ['Date', 'Title', 'Category', 'Amount (INR)', 'Split type', 'Paid by', 'Shares'];
    const body = expenses.map((e) => [
      e.expenseDate,
      e.title,
      e.category || '',
      rupees(e.amountPaise),
      e.splitType,
      e.payers.map((p) => `${name.get(p.userId) ?? p.userId} ${rupees(p.paidPaise)}`).join('; '),
      e.splits.map((s) => `${name.get(s.userId) ?? s.userId} ${rupees(s.owedPaise)}`).join('; '),
    ]);

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="group-${req.groupId}-expenses.csv"`);
    res.send(toCsv([header, ...body]));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
}