import { useState } from 'react';
import { api } from '../api.js';
import { formatMoney } from '../money.js';

export default function SettlementList({ groupId, settlements, currentUserId, onChanged }) {
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);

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

  return (
    <section className="panel">
      <h2>Settlements</h2>
      {settlements.length === 0 && <p className="muted">No settlements yet.</p>}
      <ul className="list">
        {settlements.map((s) => (
          <li key={s.id} className="row between">
            <span>
              {s.fromName} paid {s.toName} <strong>{formatMoney(s.amountPaise)}</strong>
              <span className={`tag status-${s.status}`}>{s.status}</span>
            </span>
            {s.status === 'pending' && s.toUser === currentUserId && (
              <span className="row">
                <button disabled={busyId === s.id} onClick={() => resolve(s.id, 'confirm')}>Confirm</button>
                <button className="secondary" disabled={busyId === s.id} onClick={() => resolve(s.id, 'reject')}>Reject</button>
              </span>
            )}
            {s.status === 'pending' && s.fromUser === currentUserId && (
              <button className="secondary" disabled={busyId === s.id} onClick={() => resolve(s.id, 'cancel')}>Cancel</button>
            )}
          </li>
        ))}
      </ul>
      {error && <p className="error">{error}</p>}
    </section>
  );
}