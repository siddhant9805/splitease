import { equalSplit } from './splitCalculator.js';
import { logActivity } from './activity.js';
import { nextRunDate } from './recurrence.js';
import { emitGroup } from './realtime.js';

// If the server was down for a long time, create at most this many missed runs per template
// (the newest ones). Older missed dates are skipped.
const MAX_CATCHUP = 3;

// Handles one template inside its own transaction. The row is locked (FOR UPDATE), so if two
// runners start at the same moment the second one waits, sees the template is no longer due, and does nothing.
async function runOne(pool, templateId) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const found = await client.query(
      `SELECT *, next_run_date::text AS next_run_text, CURRENT_DATE::text AS today
       FROM recurring_expenses
       WHERE id = $1 AND is_active = true AND next_run_date <= CURRENT_DATE
       FOR UPDATE`,
      [templateId]
    );
    const r = found.rows[0];
    if (!r) {
      await client.query('ROLLBACK');
      return { created: 0, paused: false };
    }

    const participantIds = r.participants.map(Number);
    const members = await client.query(
      `SELECT user_id FROM group_members
       WHERE group_id = $1 AND status = 'active' AND user_id = ANY($2::bigint[])`,
      [r.group_id, [...new Set([...participantIds, Number(r.paid_by)])]]
    );
    const active = new Set(members.rows.map((m) => Number(m.user_id)));
    const splitUsers = participantIds.filter((u) => active.has(u));

    // Payer left, or nobody to split with: pause the template instead of creating a wrong expense.
    if (!active.has(Number(r.paid_by)) || splitUsers.length === 0) {
      await client.query('UPDATE recurring_expenses SET is_active = false WHERE id = $1', [r.id]);
      await logActivity(client, {
        groupId: r.group_id,
        actorId: r.created_by,
        action: 'recurring_paused',
        details: { recurringId: r.id, title: r.title, reason: 'member_left' },
      });
      await client.query('COMMIT');
            emitGroup(r.group_id, 'recurring');
      return { created: 0, paused: true };
    }

    const dueDates = [];
    let cursor = r.next_run_text;
    while (cursor <= r.today) {
      dueDates.push(cursor);
      cursor = nextRunDate(cursor, r.frequency, r.anchor_day);
    }
    const toCreate = dueDates.slice(-MAX_CATCHUP);
    const splits = equalSplit(Number(r.amount_paise), splitUsers);

    let created = 0;
    for (const date of toCreate) {
      // The unique index (recurring_id, recurring_for) makes this safe to repeat.
      const ins = await client.query(
        `INSERT INTO expenses
           (group_id, title, amount_paise, category, expense_date, notes, split_type,
            extra_paise, created_by, recurring_id, recurring_for)
         VALUES ($1, $2, $3, $4, $5::date, $6, 'equal', 0, $7, $8, $5::date)
         ON CONFLICT (recurring_id, recurring_for) WHERE recurring_id IS NOT NULL DO NOTHING
         RETURNING id`,
        [r.group_id, r.title, r.amount_paise, r.category, date, r.notes, r.created_by, r.id]
      );
      if (!ins.rows[0]) continue;
      const expenseId = ins.rows[0].id;
      await client.query(
        'INSERT INTO expense_payers (expense_id, user_id, paid_amount_paise) VALUES ($1, $2, $3)',
        [expenseId, r.paid_by, r.amount_paise]
      );
      for (const s of splits) {
        await client.query(
          'INSERT INTO expense_splits (expense_id, user_id, owed_amount_paise) VALUES ($1, $2, $3)',
          [expenseId, s.userId, s.owedPaise]
        );
      }
      await logActivity(client, {
        groupId: r.group_id,
        actorId: r.created_by,
        action: 'expense_added',
        details: { expenseId, title: r.title, amountPaise: Number(r.amount_paise), recurringId: r.id, recurring: true },
      });
      created += 1;
    }

    await client.query(
      'UPDATE recurring_expenses SET next_run_date = $1::date, last_run_at = now() WHERE id = $2',
      [cursor, r.id]
    );
    await client.query('COMMIT');
        if (created > 0) emitGroup(r.group_id, 'expenses');
    emitGroup(r.group_id, 'recurring');
    return { created, paused: false };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// Creates the expenses for every active template that is due today or earlier.
// One broken template never stops the others.
export async function runDueRecurring(pool) {
  const summary = { created: 0, paused: 0, failed: 0 };
  const due = await pool.query(
    'SELECT id FROM recurring_expenses WHERE is_active = true AND next_run_date <= CURRENT_DATE ORDER BY id'
  );
  for (const { id } of due.rows) {
    try {
      const result = await runOne(pool, id);
      summary.created += result.created;
      if (result.paused) summary.paused += 1;
    } catch (err) {
      console.error(`Recurring template ${id} failed`, err);
      summary.failed += 1;
    }
  }
  return summary;
}