import pool from '../db/pool.js';
import { simplifyDebts } from '../utils/debtSimplifier.js';
import { cachedNets } from '../utils/netsCache.js';

// net = diya - hissa + (settlement me diya) - (settlement me liya)
// The real query. Use computeNets, which shares results for a few seconds.
async function queryNets(groupId) {
  const { rows } = await pool.query(
    `SELECT u.id AS "userId", u.name,
       COALESCE((SELECT SUM(p.paid_amount_paise) FROM expense_payers p
                 JOIN expenses e ON e.id = p.expense_id
                 WHERE e.group_id = $1 AND e.is_deleted = false AND p.user_id = u.id), 0)
     - COALESCE((SELECT SUM(s.owed_amount_paise) FROM expense_splits s
                 JOIN expenses e ON e.id = s.expense_id
                 WHERE e.group_id = $1 AND e.is_deleted = false AND s.user_id = u.id), 0)
     + COALESCE((SELECT SUM(st.amount_paise) FROM settlements st
                 WHERE st.group_id = $1 AND st.status = 'confirmed' AND st.from_user = u.id), 0)
     - COALESCE((SELECT SUM(st.amount_paise) FROM settlements st
                 WHERE st.group_id = $1 AND st.status = 'confirmed' AND st.to_user = u.id), 0)
       AS net
     FROM users u
     WHERE u.id IN (
       SELECT user_id FROM group_members WHERE group_id = $1 AND status = 'active'
       UNION SELECT user_id FROM expense_payers p JOIN expenses e ON e.id = p.expense_id WHERE e.group_id = $1
       UNION SELECT user_id FROM expense_splits s JOIN expenses e ON e.id = s.expense_id WHERE e.group_id = $1
     )
     ORDER BY u.id`,
    [groupId]
  );
  return rows.map((r) => ({ userId: r.userId, name: r.name, net: Number(r.net) }));
}

export const computeNets = (groupId) => cachedNets(groupId, () => queryNets(groupId));

export async function getBalances(req, res) {
  try {
    res.json({ balances: await computeNets(req.groupId) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
}

export async function getSimplifiedDebts(req, res) {
  try {
    const nets = await computeNets(req.groupId);
    const names = new Map(nets.map((n) => [n.userId, n.name]));
    const debts = simplifyDebts(nets).map((p) => ({
      ...p, fromName: names.get(p.from), toName: names.get(p.to),
    }));
    res.json({ debts });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
}