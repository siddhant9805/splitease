import { useState } from 'react';
import { api } from '../api.js';
import { formatMoney } from '../money.js';

export default function ExpenseList({ groupId, expenses, members, currentUserId, isAdmin, onChanged }) {
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const nameOf = (id) => members.find((m) => m.id === id)?.name ?? `User ${id}`;

  async function remove(expense) {
    if (!window.confirm(`Delete "${expense.title}"?`)) return;
    setBusyId(expense.id);
    setError('');
    try {
      await api(`/groups/${groupId}/expenses/${expense.id}`, { method: 'DELETE' });
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  if (expenses.length === 0) return <p className="muted">No expenses yet.</p>;

  return (
    <>
      {error && <p className="error">{error}</p>}
      <ul className="list">
        {expenses.map((e) => (
          <li key={e.id}>
            <div className="row between">
              <strong>{e.title}</strong>
              <strong>{formatMoney(e.amountPaise)}</strong>
            </div>
            <div className="muted">
              {e.expenseDate} · paid by {e.payers.map((p) => nameOf(p.userId)).join(', ')} · split {e.splitType}
            </div>
            <div className="muted small-text">
              {e.splits.map((s) => `${nameOf(s.userId)} ${formatMoney(s.owedPaise)}`).join(' · ')}
            </div>
            {(e.createdBy === currentUserId || isAdmin) && (
              <button className="secondary" disabled={busyId === e.id} onClick={() => remove(e)}>
                {busyId === e.id ? 'Deleting...' : 'Delete'}
              </button>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}