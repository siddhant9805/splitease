import { useState } from 'react';
import { api } from '../api.js';
import { formatMoney, toPaise, toRupeeString } from '../money.js';
import Avatar from './Avatar.jsx';
import styles from './BalanceSummary.module.css';

export default function BalanceSummary({
  groupId,
  balances,
  debts,
  settlements,
  currentUserId,
  onChanged,
}) {
  const [busyKey, setBusyKey] = useState('');
  const [error, setError] = useState('');
  const [copiedKey, setCopiedKey] = useState('');
  const [amounts, setAmounts] = useState({});

  const hasPending = (d) =>
    settlements.some(
      (s) =>
        s.status === 'pending' &&
        s.fromUser === d.from &&
        s.toUser === d.to
    );

  const label = (id, name) => (id === currentUserId ? 'You' : name);

  async function copySummary(d, key) {
    const text = `${label(d.from, d.fromName)} -> ${label(d.to, d.toName)}: ${formatMoney(d.amountPaise)}`;
    try {
      await navigator.clipboard?.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? '' : prev)), 1800);
    } catch {
      setCopiedKey('');
    }
  }

  async function markPaid(debt, key) {
    if (busyKey) return;
    const text = amounts[key] ?? toRupeeString(debt.amountPaise);
    const paise = toPaise(text);
    if (paise === null || paise <= 0) return setError('Enter a valid amount');
    if (paise > debt.amountPaise) {
      return setError(
        `You cannot pay more than ${formatMoney(debt.amountPaise)}`
      );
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

  const withBalance = balances.filter((b) => b.net !== 0).length;

  return (
    <section className={styles.card}>
      <h2 className={styles.heading}>
        Smart Debt Simplifier <span aria-hidden="true">⚡</span>
      </h2>

      {debts.length === 0 && (
        <p className={styles.settled}>
          🎉 Everyone is settled up. Zero debt!
        </p>
      )}

      <div className={styles.debts}>
        {debts.map((d, i) => {
          const key = `${d.from}-${d.to}-${d.amountPaise}`;
          const mePays = d.from === currentUserId;
          const meReceives = d.to === currentUserId;

          return (
            <article
              key={key}
              className={`${styles.debt} ${styles[`tone${i % 3}`]}`}
            >
              <div className={styles.top}>
                <Avatar id={d.from} name={d.fromName} size={40} />
                <div className={styles.who}>
                  <span className={styles.line}>
                    <strong>{label(d.from, d.fromName)}</strong>{' '}
                    {mePays ? 'pay' : 'pays'}{' '}
                    <strong>{label(d.to, d.toName)}</strong> →
                  </span>
                  <span className={styles.amount}>
                    {formatMoney(d.amountPaise)}
                  </span>
                </div>
                <button
                  type="button"
                  className={styles.copyBtn}
                  onClick={() => copySummary(d, key)}
                >
                  {copiedKey === key ? 'Copied' : 'Copy'}
                </button>
              </div>

              {mePays &&
                (hasPending(d) ? (
                  <span className={styles.pending}>
                    Waiting for confirmation
                  </span>
                ) : (
                  <div className={styles.actions}>
                    <input
                      className={styles.amountInput}
                      inputMode="decimal"
                      aria-label="Amount to pay"
                      value={amounts[key] ?? toRupeeString(d.amountPaise)}
                      onChange={(e) =>
                        setAmounts({ ...amounts, [key]: e.target.value })
                      }
                    />
                    <button
                      type="button"
                      className={styles.pay}
                      disabled={!!busyKey}
                      onClick={() => markPaid(d, key)}
                    >
                      {busyKey === key ? 'Saving...' : 'Mark as paid'}
                    </button>
                  </div>
                ))}

              {meReceives && (
                <span className={styles.receive}>You will receive this</span>
              )}
            </article>
          );
        })}
      </div>

      {debts.length > 0 && (
        <p className={styles.footer}>
          ⚡ {withBalance} {withBalance === 1 ? 'balance' : 'balances'}{' '}
          simplified to just {debts.length}{' '}
          {debts.length === 1 ? 'payment' : 'payments'}
        </p>
      )}

      {error && <p className="error">{error}</p>}

      <h3 className={styles.sub}>Balances</h3>
      <ul className={styles.balances}>
        {balances.map((b) => (
          <li key={b.userId} className={styles.balRow}>
            <Avatar id={b.userId} name={b.name} size={30} />
            <span className={styles.balName}>
              {b.name}
              {b.userId === currentUserId ? ' (you)' : ''}
            </span>
            {b.net === 0 && <span className="muted">settled up</span>}
            {b.net > 0 && (
              <span className="ok">gets back {formatMoney(b.net)}</span>
            )}
            {b.net < 0 && (
              <span className="warn">owes {formatMoney(-b.net)}</span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}