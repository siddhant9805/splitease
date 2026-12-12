import { useState } from 'react';
import { api } from '../api.js';
import { formatMoney, toPaise, toRupeeString } from '../money.js';

export default function BalanceSummary({ groupId, balances, debts, settlements, currentUserId, onChanged }) {
  const [busyKey, setBusyKey] = useState('');
  const [error, setError] = useState('');
  const [amounts, setAmounts] = useState({}); // custom amount per suggestion, as a rupee string

  const hasPending = (d) =>
    settlements.some((s) => s.status === 'pending' && s.fromUser === d.from && s.toUser === d.to);

  async function markPaid(debt, key) {
    if (busyKey) return; // ignore clicks while a request is running
    const text = amounts[key] ?? toRupeeString(debt.amountPaise);
    const paise = toPaise(text);
    if (paise === null || paise <= 0) return setError('Enter a valid amount');
    if (paise > debt.amountPaise) {
      return setError(`You cannot pay more than ${formatMoney(debt.amountPaise)}`);
    }
    setBusyKey(key);
    setError('');
    try {
      await api(`/groups/${groupId}/settlements`, {
        method: 'POST',
        headers: { 'Idempotency-Key': crypto.randomUUID() },
        body: { toUserId: debt.to, amountPaise: paise, method: 'cash' },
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
                    <span className="row">
                      <input
                        className="small"
                        inputMode="decimal"
                        aria-label="Amount to pay"
                        value={amounts[key] ?? toRupeeString(d.amountPaise)}
                        onChange={(e) => setAmounts({ ...amounts, [key]: e.target.value })}
                      />
                      <button disabled={!!busyKey} onClick={() => markPaid(d, key)}>
                        {busyKey === key ? 'Saving...' : 'Mark as paid'}
                      </button>
                    </span>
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