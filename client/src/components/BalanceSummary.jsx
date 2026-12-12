import { useState } from 'react';
import { api } from '../api.js';
import { formatMoney } from '../money.js';

export default function BalanceSummary({ groupId, balances, debts, settlements, currentUserId, onChanged }) {
  const [busyKey, setBusyKey] = useState('');
  const [error, setError] = useState('');

  const hasPending = (d) =>
    settlements.some((s) => s.status === 'pending' && s.fromUser === d.from && s.toUser === d.to);

  async function markPaid(debt) {
    if (busyKey) return; // ignore clicks while a request is running
    const key = `${debt.from}-${debt.to}-${debt.amountPaise}`;
    setBusyKey(key);
    setError('');
    try {
      await api(`/groups/${groupId}/settlements`, {
        method: 'POST',
        headers: { 'Idempotency-Key': crypto.randomUUID() },
        body: { toUserId: debt.to, amountPaise: debt.amountPaise, method: 'cash' },
      });
      onChanged();
    } catch (err) {
      setError(err.message);
      onChanged();
    } finally {
      setBusyKey('');
    }
  }

  return (
    <section className="panel">
      <h2>Balances</h2>
      <ul className="list">
        {balances.map((b) => (
          <li key={b.userId} className="row between">
            <span>{b.name}{b.userId === currentUserId ? ' (you)' : ''}</span>
            {b.net === 0 && <span className="muted">settled up</span>}
            {b.net > 0 && <span className="ok">gets back {formatMoney(b.net)}</span>}
            {b.net < 0 && <span className="warn">owes {formatMoney(-b.net)}</span>}
          </li>
        ))}
      </ul>

      <h2>Suggested payments</h2>
      {debts.length === 0 && <p className="muted">Everyone is settled up.</p>}
      <ul className="list">
        {debts.map((d) => {
          const key = `${d.from}-${d.to}-${d.amountPaise}`;
          return (
            <li key={key} className="row between">
              <span>{d.fromName} pays {d.toName} <strong>{formatMoney(d.amountPaise)}</strong></span>
              {d.from === currentUserId && (
                hasPending(d)
                  ? <span className="tag status-pending">waiting for confirmation</span>
                  : (
                    <button disabled={!!busyKey} onClick={() => markPaid(d)}>
                      {busyKey === key ? 'Saving...' : 'Mark as paid'}
                    </button>
                  )
              )}
            </li>
          );
        })}
      </ul>
      {error && <p className="error">{error}</p>}
    </section>
  );
}