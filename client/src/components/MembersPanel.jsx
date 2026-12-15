import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import Avatar from './Avatar.jsx';
import styles from './MembersPanel.module.css';

export default function MembersPanel({ groupId, members, isAdmin, currentUserId, onChanged }) {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState(null);

  async function addMember(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api(`/groups/${groupId}/members`, { method: 'POST', body: { email } });
      setEmail('');
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function setRole(member, role) {
    setError('');
    setBusyId(member.id);
    try {
      await api(`/groups/${groupId}/members/${member.id}`, { method: 'PATCH', body: { role } });
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  async function removeMember(member) {
    if (!window.confirm(`Remove ${member.name} from this group?`)) return;
    setError('');
    setBusyId(member.id);
    try {
      await api(`/groups/${groupId}/members/${member.id}`, { method: 'DELETE' });
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  async function leaveGroup() {
    if (!window.confirm('Leave this group?')) return;
    setError('');
    try {
      await api(`/groups/${groupId}/members/${currentUserId}`, { method: 'DELETE' });
      navigate('/');
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <section className={styles.card}>
      <h2 className={styles.heading}>Members ({members.length})</h2>
      <ul className={styles.list}>
        {members.map((m) => {
          const isSelf = m.id === currentUserId;
          return (
            <li key={m.id} className={styles.row}>
              <Avatar id={m.id} name={m.name} size={38} />
              <div className={styles.info}>
                <span className={styles.name}>{m.name}{isSelf ? ' (you)' : ''}</span>
                <span className={styles.email}>{m.email}</span>
              </div>
              {m.role === 'admin' && <span className="tag admin">admin</span>}

              {isAdmin && !isSelf && (
                <span className={styles.actions}>
                  <button
                    className={styles.linkBtn}
                    disabled={busyId === m.id}
                    onClick={() => setRole(m, m.role === 'admin' ? 'member' : 'admin')}
                  >
                    {m.role === 'admin' ? 'Remove admin' : 'Make admin'}
                  </button>
                  <button
                    className={`${styles.linkBtn} ${styles.danger}`}
                    disabled={busyId === m.id}
                    onClick={() => removeMember(m)}
                  >
                    Remove
                  </button>
                </span>
              )}
            </li>
          );
        })}
      </ul>

      {isAdmin && (
        <form className={styles.add} onSubmit={addMember}>
          <input
            type="email"
            placeholder="Add a member by email"
            aria-label="Member's email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <button disabled={busy}>{busy ? 'Adding...' : 'Add member'}</button>
        </form>
      )}
      {error && <p className="error">{error}</p>}
      <button className={`secondary ${styles.leave}`} onClick={leaveGroup}>Leave group</button>
    </section>
  );
}