import { useMemo, useState } from 'react';
import { api } from '../api.js';
import { CATEGORIES } from '../categories.js';
import { formatMoney, toPaise } from '../money.js';
import { useFetch } from '../useFetch.js';
import Modal from './Modal.jsx';
import styles from './RecurringPanel.module.css';

function todayIso() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export default function RecurringPanel({
  groupId,
  members = [],
  currentUserId,
  isAdmin = false,
  onChanged,
}) {
  const { data, error, loading, reload } = useFetch(
    `/groups/${groupId}/recurring`
  );

  const [modalOpen, setModalOpen] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [actionError, setActionError] = useState('');

  const [title, setTitle] = useState('');
  const [amountRupees, setAmountRupees] = useState('');
  const [paidBy, setPaidBy] = useState(() => String(currentUserId ?? ''));
  const [participants, setParticipants] = useState(() =>
    members.map((m) => m.id)
  );
  const [frequency, setFrequency] = useState('monthly');
  const [startDate, setStartDate] = useState(todayIso);
  const [category, setCategory] = useState(() => CATEGORIES[0]?.name ?? 'Other');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const memberNameById = useMemo(() => {
    const map = new Map();
    for (const m of members) map.set(m.id, m.name);
    return map;
  }, [members]);

  const items = data?.recurring ?? [];

  function openCreateModal() {
    setFormError('');
    setTitle('');
    setAmountRupees('');
    setPaidBy(
      members.some((m) => m.id === currentUserId)
        ? String(currentUserId)
        : String(members[0]?.id ?? '')
    );
    setParticipants(members.map((m) => m.id));
    setFrequency('monthly');
    setStartDate(todayIso());
    setCategory(CATEGORIES[0]?.name ?? 'Other');
    setNotes('');
    setModalOpen(true);
  }

  function toggleParticipant(id) {
    setParticipants((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function handleCreate(e) {
    e.preventDefault();
    setFormError('');

    const paise = toPaise(amountRupees);
    if (!title.trim()) {
      setFormError('Title is required.');
      return;
    }
    if (!Number.isInteger(paise) || paise <= 0) {
      setFormError('Enter a valid positive amount.');
      return;
    }
    if (participants.length === 0) {
      setFormError('Select at least one participant.');
      return;
    }

    setSubmitting(true);
    try {
      await api(`/groups/${groupId}/recurring`, {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          amountPaise: paise,
          paidBy: Number(paidBy),
          participants,
          frequency,
          startDate,
          category,
          notes: notes.trim() || undefined,
        }),
      });
      setModalOpen(false);
      await reload();
      onChanged?.();
    } catch (err) {
      setFormError(err.message || 'Failed to create recurring expense');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleActive(item) {
    setActionError('');
    setBusyId(item.id);
    try {
      await api(`/groups/${groupId}/recurring/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !item.isActive }),
      });
      await reload();
      onChanged?.();
    } catch (err) {
      setActionError(err.message || 'Failed to update status');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(item) {
    if (!window.confirm(`Delete recurring expense "${item.title}"?`)) return;
    setActionError('');
    setBusyId(item.id);
    try {
      await api(`/groups/${groupId}/recurring/${item.id}`, {
        method: 'DELETE',
      });
      await reload();
      onChanged?.();
    } catch (err) {
      setActionError(err.message || 'Failed to delete recurring expense');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="panel" style={{ margin: 0, scrollMarginTop: 16 }}>
      <div className={`row between ${styles.header}`}>
        <h2 style={{ margin: 0 }}>Recurring Expenses</h2>
        <button type="button" onClick={openCreateModal}>
          + Add Recurring
        </button>
      </div>

      {loading && <p className="muted">Loading...</p>}
      {error && <p className="error">{error}</p>}
      {actionError && (
        <p className="error" style={{ marginTop: 10 }}>
          {actionError}
        </p>
      )}

      {!loading && !error && items.length === 0 && (
        <p className="muted small-text" style={{ marginTop: 12 }}>
          No recurring expenses set up yet.
        </p>
      )}

      {items.length > 0 && (
        <ul className={styles.list}>
          {items.map((item) => {
            const canManage = isAdmin || item.createdBy === currentUserId;
            const payerLabel =
              item.paidByName ||
              memberNameById.get(item.paidBy) ||
              `User #${item.paidBy}`;
            const freqLabel =
              item.frequency === 'weekly' ? 'Every week' : 'Every month';

            return (
              <li key={item.id} className={styles.item}>
                <div className={styles.main}>
                  <div className={styles.titleRow}>
                    <strong>{item.title}</strong>
                    <span
                      className={`${styles.badge} ${
                        item.isActive ? styles.active : styles.paused
                      }`}
                    >
                      {item.isActive ? 'Active' : 'Paused'}
                    </span>
                  </div>
                  <div className="muted small-text">
                    {freqLabel} · Next: {item.nextRunDate} · Paid by{' '}
                    {payerLabel} · {item.participants?.length ?? 0} split
                  </div>
                </div>

                <div className={styles.right}>
                  <span className={styles.amount}>
                    {formatMoney(item.amountPaise)}
                  </span>

                  {canManage && (
                    <div className={styles.actions}>
                      <button
                        type="button"
                        className="secondary"
                        disabled={busyId === item.id}
                        onClick={() => handleToggleActive(item)}
                      >
                        {item.isActive ? 'Pause' : 'Resume'}
                      </button>
                      <button
                        type="button"
                        className="secondary"
                        disabled={busyId === item.id}
                        onClick={() => handleDelete(item)}
                      >
                        Delete
                      </button>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {modalOpen && (
        <Modal
          title="Add Recurring Expense"
          onClose={() => !submitting && setModalOpen(false)}
        >
          <form onSubmit={handleCreate} className={styles.form}>
            <label className={styles.field}>
              <span>Title</span>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Monthly Rent"
                required
              />
            </label>

            <div className={styles.twoCol}>
              <label className={styles.field}>
                <span>Amount (₹)</span>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={amountRupees}
                  onChange={(e) => setAmountRupees(e.target.value)}
                  placeholder="0.00"
                  required
                />
              </label>

              <label className={styles.field}>
                <span>Paid By</span>
                <select
                  value={paidBy}
                  onChange={(e) => setPaidBy(e.target.value)}
                >
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className={styles.twoCol}>
              <label className={styles.field}>
                <span>Frequency</span>
                <select
                  value={frequency}
                  onChange={(e) => setFrequency(e.target.value)}
                >
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                </select>
              </label>

              <label className={styles.field}>
                <span>Start Date</span>
                <input
                  type="date"
                  min={todayIso()}
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  required
                />
              </label>
            </div>

            <label className={styles.field}>
              <span>Category</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                {CATEGORIES.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>

            <div className={styles.field}>
              <span>Split Equally Among</span>
              <div className={styles.checks}>
                {members.map((m) => (
                  <label key={m.id} className={styles.checkItem}>
                    <input
                      type="checkbox"
                      checked={participants.includes(m.id)}
                      onChange={() => toggleParticipant(m.id)}
                    />
                    <span>{m.name}</span>
                  </label>
                ))}
              </div>
            </div>

            <label className={styles.field}>
              <span>Notes (optional)</span>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional note"
              />
            </label>

            {formError && <p className="error">{formError}</p>}

            <div className={styles.footer}>
              <button
                type="button"
                className="secondary"
                disabled={submitting}
                onClick={() => setModalOpen(false)}
              >
                Cancel
              </button>
              <button type="submit" disabled={submitting}>
                {submitting ? 'Saving...' : 'Save Recurring'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}