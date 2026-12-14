import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { GROUP_TYPES, groupMeta } from '../groupTypes.js';
import { useFetch } from '../useFetch.js';
import Modal from '../components/Modal.jsx';
import styles from './Dashboard.module.css';

export default function Dashboard() {
  const { data, error, loading, reload } = useFetch('/groups');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: '', type: 'trip' });
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  function closeModal() {
    setOpen(false);
    setFormError('');
  }

  async function createGroup(e) {
    e.preventDefault();
    setFormError('');
    setBusy(true);
    try {
      await api('/groups', { method: 'POST', body: form });
      setForm({ name: '', type: 'trip' });
      setOpen(false);
      reload();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className={styles.top}>
        <div>
          <h1 className={styles.title}>Your Groups</h1>
          <p className={styles.sub}>Pick a group to see expenses, balances and who owes whom.</p>
        </div>
        <button className={styles.newBtn} onClick={() => setOpen(true)}>+ New Group</button>
      </div>

      {loading && <p>Loading...</p>}
      {error && <p className="error">{error}</p>}

      {data && data.groups.length === 0 && (
        <div className={styles.empty}>
          <span className={styles.emptyEmoji} aria-hidden="true">🌴</span>
          <strong>No groups yet</strong>
          <p>Create your first group and start splitting expenses.</p>
        </div>
      )}

      <ul className={styles.grid}>
        {data?.groups.map((g) => {
          const meta = groupMeta(g.type);
          return (
            <li key={g.id}>
              <Link to={`/groups/${g.id}`} className={styles.card}>
                <span
                  className={styles.icon}
                  style={{ background: `linear-gradient(135deg, ${meta.from}, ${meta.to})` }}
                  aria-hidden="true"
                >
                  {meta.emoji}
                </span>
                <span className={styles.info}>
                  <span className={styles.name}>{g.name}</span>
                  <span className={styles.tags}>
                    <span className="tag">{meta.label}</span>
                    {g.role === 'admin' && <span className="tag admin">admin</span>}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>

      {open && (
        <Modal title="🌴 Create a New Group" onClose={closeModal}>
          <form className={styles.modalForm} onSubmit={createGroup}>
            <label>
              <span className={styles.modalLabel}>Group name</span>
              <input
                style={{ width: '100%' }}
                placeholder="e.g. Goa Trip 2026"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
                maxLength={60}
                autoFocus
              />
            </label>

            <div>
              <span className={styles.modalLabel}>Type</span>
              <div className={styles.typeRow} role="group" aria-label="Group type">
                {GROUP_TYPES.map((t) => (
                  <button
                    key={t.value}
                    type="button"
                    className={`${styles.typePill} ${form.type === t.value ? styles.typeOn : ''}`}
                    aria-pressed={form.type === t.value}
                    onClick={() => setForm({ ...form, type: t.value })}
                  >
                    {t.emoji} {t.label}
                  </button>
                ))}
              </div>
            </div>

            {formError && <p className="error">{formError}</p>}

            <div className={styles.modalFooter}>
              <button type="button" className={styles.cancel} onClick={closeModal}>Cancel</button>
              <button className={styles.create} disabled={busy}>{busy ? 'Creating...' : 'Create group'}</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}