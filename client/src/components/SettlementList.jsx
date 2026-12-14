import { useState } from 'react';
import { api } from '../api.js';
import { formatMoney } from '../money.js';
import Avatar from './Avatar.jsx';
import styles from './SettlementList.module.css';

export default function SettlementList({ groupId, settlements, currentUserId, onChanged }) {
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [showHistory, setShowHistory] = useState(false);

  async function resolve(id, action) {
    setBusyId(id);
    setError('');
    try {
      await api(`/groups/${groupId}/settlements/${id}/${action}`, { method: 'PATCH' });
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  const pending = settlements.filter((s) => s.status === 'pending');
  const history = settlements.filter((s) => s.status !== 'pending');

  function renderRow(s) {
    return (
      <li key={s.id} className={styles.row}>
        <Avatar id={s.fromUser} name={s.fromName} size={36} />
        <div className={styles.text}>
          <span>
            <strong>{s.fromUser === currentUserId ? 'You' : s.fromName}</strong> paid{' '}
            <strong>{s.toUser === currentUserId ? 'You' : s.toName}</strong>
          </span>
          <span className={styles.amount}>{formatMoney(s.amountPaise)}</span>
          <span className={`tag status-${s.status} ${styles.status}`}>{s.status}</span>
        </div>
        <div className={styles.actions}>
          {s.status === 'pending' && s.toUser === currentUserId && (
            <>
              <button className={styles.confirm} disabled={busyId === s.id} onClick={() => resolve(s.id, 'confirm')}>Confirm</button>
              <button className="secondary" disabled={busyId === s.id} onClick={() => resolve(s.id, 'reject')}>Reject</button>
            </>
          )}
          {s.status === 'pending' && s.fromUser === currentUserId && (
            <button className="secondary" disabled={busyId === s.id} onClick={() => resolve(s.id, 'cancel')}>Cancel</button>
          )}
        </div>
      </li>
    );
  }

  return (
    <section className={styles.card}>
      <h2 className={styles.heading}>Settlements</h2>
      {pending.length === 0 && <p className="muted">No pending payments.</p>}
      {pending.length > 0 && <ul className={styles.list}>{pending.map(renderRow)}</ul>}

      {history.length > 0 && (
        <>
          <button type="button" className={styles.historyBtn} onClick={() => setShowHistory(!showHistory)} aria-expanded={showHistory}>
            {showHistory ? 'Hide history' : `Show history (${history.length})`}
          </button>
          {showHistory && <ul className={styles.list}>{history.map(renderRow)}</ul>}
        </>
      )}
      {error && <p className="error">{error}</p>}
    </section>
  );
}