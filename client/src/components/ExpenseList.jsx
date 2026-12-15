import { useState } from 'react';
import { api } from '../api.js';
import { categoryMeta } from '../categories.js';
import { formatMoney } from '../money.js';
import ExpenseForm from './ExpenseForm.jsx';
import ExpenseComments from './ExpenseComments.jsx';
import Modal from './Modal.jsx';
import styles from './ExpenseList.module.css';

const SPLIT_LABELS = {
  exact: 'Exact amounts',
  percent: 'By percentage',
  percentage: 'By percentage',
  shares: 'By shares',
  items: 'By items',
};

function shortDate(value) {
  const [y, m, d] = String(value).slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return String(value);

  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

export default function ExpenseList({
  groupId,
  expenses,
  members,
  currentUserId,
  isAdmin,
  onChanged,
}) {
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [commentsExpense, setCommentsExpense] = useState(null);

  const nameOf = (id) =>
    Number(id) === Number(currentUserId)
      ? 'You'
      : members.find((m) => Number(m.id) === Number(id))?.name ??
        `User ${id}`;

  async function remove(expense) {
    if (!window.confirm(`Delete "${expense.title}"?`)) return;

    setBusyId(expense.id);
    setError('');

    try {
      await api(`/groups/${groupId}/expenses/${expense.id}`, {
        method: 'DELETE',
      });

      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  async function dispute(expense) {
    const entered = window.prompt(
      'Why are you disputing this expense? (Optional, up to 300 characters)',
      ''
    );

    if (entered === null) return;

    if (entered.length > 300) {
      setError('Dispute reason must be 300 characters or fewer.');
      return;
    }

    setBusyId(expense.id);
    setError('');

    try {
      await api(
        `/groups/${groupId}/expenses/${expense.id}/dispute`,
        {
          method: 'POST',
          body: { reason: entered.trim() },
        }
      );

      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  async function resolve(expense) {
    if (!window.confirm(`Resolve the dispute for "${expense.title}"?`)) {
      return;
    }

    setBusyId(expense.id);
    setError('');

    try {
      await api(
        `/groups/${groupId}/expenses/${expense.id}/dispute`,
        { method: 'DELETE' }
      );

      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  if (expenses.length === 0) {
    return <p className="muted">No expenses yet.</p>;
  }

  const editingExpense = expenses.find((e) => e.id === editingId);

  return (
    <>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <ul className={styles.list}>
        {expenses.map((e) => {
          const canManage =
            Number(e.createdBy) === Number(currentUserId) || isAdmin;

          const isDisputed = e.disputedBy != null;
          const isRecurring = Boolean(e.recurringId || e.isRecurring);

          const canResolve =
            isDisputed &&
            (Number(e.disputedBy) === Number(currentUserId) ||
              canManage);

          const multiPayer = e.payers.length > 1;
          const cat = categoryMeta(e.category);

          const paid =
            e.payers.find(
              (p) => Number(p.userId) === Number(currentUserId)
            )?.paidPaise ?? 0;

          const owed =
            e.splits.find(
              (s) => Number(s.userId) === Number(currentUserId)
            )?.owedPaise ?? 0;

          const involved = paid > 0 || owed > 0;
          const net = paid - owed;

          const payerText =
            e.payers.length === 1
              ? nameOf(e.payers[0].userId)
              : `${nameOf(e.payers[0].userId)} +${e.payers.length - 1}`;

          const splitCount = Array.isArray(e.splits) ? e.splits.length : 0;

          let badge = {
            text: 'Not involved',
            cls: styles.neutral,
          };

          if (involved && net > 0) {
            badge = {
              text: `You lent ${formatMoney(net)}`,
              cls: styles.good,
            };
          } else if (involved && net < 0) {
            badge = {
              text: `You owe ${formatMoney(-net)}`,
              cls: styles.bad,
            };
          } else if (involved) {
            badge = {
              text: 'Even',
              cls: styles.neutral,
            };
          }

          const splitLabel =
            SPLIT_LABELS[e.splitType] ||
            (splitCount > 0 ? `Split ${splitCount} ways` : null);

          return (
            <li
              key={e.id}
              className={`${styles.row} ${
                isDisputed ? styles.disputedRow : ''
              }`}
            >
              <div
                className={styles.icon}
                style={{ background: cat.bg }}
                aria-hidden="true"
              >
                {cat.emoji}
              </div>

              <div className={styles.main}>
                <span className={styles.title}>{e.title}</span>

                <span className={styles.meta}>
                  {shortDate(e.expenseDate)} · Paid by {payerText}
                  {splitCount > 0 ? ` · ${splitCount} members` : ''}
                </span>

                {isDisputed && (
                  <span
                    className={styles.disputeInfo}
                    title={e.disputedReason || 'No reason provided'}
                  >
                    <strong>Disputed</strong>
                    {e.disputedReason
                      ? ` · ${e.disputedReason}`
                      : ' · No reason provided'}
                  </span>
                )}

                <span className={styles.actions}>
                  <button
                    type="button"
                    className={styles.textBtn}
                    onClick={() => setCommentsExpense(e)}
                  >
                    💬 Comments
                  </button>

                  {!isDisputed && (
                    <button
                      type="button"
                      className={styles.textBtn}
                      disabled={busyId === e.id}
                      onClick={() => dispute(e)}
                    >
                      Dispute
                    </button>
                  )}

                  {canResolve && (
                    <button
                      type="button"
                      className={`${styles.textBtn} ${styles.resolveBtn}`}
                      disabled={busyId === e.id}
                      onClick={() => resolve(e)}
                    >
                      {busyId === e.id ? 'Please wait...' : 'Resolve'}
                    </button>
                  )}

                  {canManage && (
                    <>
                      {multiPayer ? (
                        <span className="muted small-text">
                          Multiple payers: editing is not supported in the UI yet.
                        </span>
                      ) : (
                        <button
                          type="button"
                          className={styles.textBtn}
                          onClick={() => setEditingId(e.id)}
                        >
                          Edit
                        </button>
                      )}

                      <button
                        type="button"
                        className={styles.textBtn}
                        disabled={busyId === e.id}
                        onClick={() => remove(e)}
                      >
                        {busyId === e.id ? 'Working...' : 'Delete'}
                      </button>
                    </>
                  )}
                </span>
              </div>

              <div className={styles.right}>
                <span className={styles.amount}>
                  {formatMoney(e.amountPaise)}
                </span>

                <span className={styles.badges}>
                  {isRecurring && (
                    <span className={`${styles.pill} ${styles.recurring}`}>
                      🔁 Recurring
                    </span>
                  )}

                  {isDisputed && (
                    <span className={`${styles.pill} ${styles.disputed}`}>
                      Disputed
                    </span>
                  )}

                  {splitLabel && (
                    <span className={`${styles.pill} ${styles.split}`}>
                      {splitLabel}
                    </span>
                  )}

                  <span className={`${styles.pill} ${badge.cls}`}>
                    {badge.text}
                  </span>
                </span>
              </div>
            </li>
          );
        })}
      </ul>

      {editingExpense && (
        <Modal
          title="✏️ Edit Expense"
          onClose={() => setEditingId(null)}
        >
          <ExpenseForm
            groupId={groupId}
            members={members}
            currentUserId={currentUserId}
            expense={editingExpense}
            onCancel={() => setEditingId(null)}
            onCreated={() => {
              setEditingId(null);
              onChanged();
            }}
          />
        </Modal>
      )}

      {commentsExpense && (
        <ExpenseComments
          groupId={groupId}
          expense={commentsExpense}
          currentUserId={currentUserId}
          isAdmin={isAdmin}
          onClose={() => setCommentsExpense(null)}
          onChanged={onChanged}
        />
      )}
    </>
  );
}